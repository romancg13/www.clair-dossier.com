#!/usr/bin/env python3
"""Contrôle SEO/GEO déterministe CLAIR — bibliothèque standard Python uniquement.

Deux modes :
  --url https://exemple.fr          site déployé (production, preview Vercel, recette)
  --dir dist --site-url https://…   sortie de build statique (PR, avant déploiement)

Attente :
  --expect indexable  production publique : toute page du sitemap doit être indexable
  --expect noindex    preview, recette, console, espace client : rien ne doit être indexable

Codes de sortie : 0 = aucune erreur (ou aucune erreur nouvelle par rapport à --baseline), 1 = erreurs, 2 = usage.
Aucun appel payant, aucune clé : seules des requêtes HTTP publiques vers le site contrôlé.
Le secret de contournement Vercel (VERCEL_AUTOMATION_BYPASS_SECRET) n'est jamais affiché.
"""
from __future__ import annotations

import argparse
import json
import os
import re
import sys
import time
import urllib.error
import urllib.parse
import urllib.request
import urllib.robotparser
from collections import Counter, defaultdict
from html.parser import HTMLParser
from pathlib import Path
from xml.etree import ElementTree as ET

VERSION = "1.0.0"
UA = f"CLAIR-SEO-Check/{VERSION}"
SEVERITIES = ("erreur", "alerte", "info")

# Jetons robots.txt documentés par les éditeurs (voir SEO-GEO.md de clair-devops pour les sources).
BOTS = [
    ("Googlebot", "Google", "recherche"),
    ("Bingbot", "Microsoft", "recherche (Bing, Copilot)"),
    ("OAI-SearchBot", "OpenAI", "recherche ChatGPT"),
    ("ChatGPT-User", "OpenAI", "action d'un utilisateur"),
    ("GPTBot", "OpenAI", "entraînement"),
    ("Claude-SearchBot", "Anthropic", "recherche"),
    ("Claude-User", "Anthropic", "action d'un utilisateur"),
    ("ClaudeBot", "Anthropic", "entraînement"),
    ("PerplexityBot", "Perplexity", "recherche"),
    ("Perplexity-User", "Perplexity", "action d'un utilisateur"),
    ("Google-Extended", "Google", "entraînement et ancrage Gemini (sans effet sur la recherche)"),
    ("Applebot", "Apple", "recherche"),
    ("Applebot-Extended", "Apple", "entraînement"),
    ("CCBot", "Common Crawl", "corpus ouvert"),
]


# --------------------------------------------------------------------------- analyse HTML
class PageParser(HTMLParser):
    def __init__(self) -> None:
        super().__init__(convert_charrefs=True)
        self.lang = None
        self.title_parts: list[str] = []
        self.titles = 0
        self.in_title = False
        self.meta: dict[str, list[str]] = defaultdict(list)
        self.canonicals: list[str] = []
        self.hreflang: list[tuple[str, str]] = []
        self.headings: list[tuple[int, str]] = []
        self._heading: int | None = None
        self._heading_text: list[str] = []
        self.links: list[str] = []
        self.images: list[dict] = []
        self.resources: list[str] = []
        self.jsonld: list[str] = []
        self._in_jsonld = False
        self._jsonld_buf: list[str] = []
        self._skip = 0  # script/style/noscript/template
        self._svg = 0
        self.text_len = 0

    def handle_starttag(self, tag, attrs):
        a = {k.lower(): (v or "") for k, v in attrs}
        if tag == "svg":
            self._svg += 1
        if tag == "html" and self.lang is None:
            self.lang = a.get("lang", "").strip() or None
        elif tag == "title" and not self._svg:
            self.titles += 1
            self.in_title = True
        elif tag == "meta":
            key = (a.get("name") or a.get("property") or a.get("http-equiv") or "").lower()
            if key:
                self.meta[key].append(a.get("content", ""))
        elif tag == "link":
            rel = a.get("rel", "").lower().split()
            if "canonical" in rel:
                self.canonicals.append(a.get("href", ""))
            if "alternate" in rel and a.get("hreflang"):
                self.hreflang.append((a["hreflang"], a.get("href", "")))
            if "stylesheet" in rel or "preload" in rel or "icon" in rel:
                self.resources.append(a.get("href", ""))
        elif tag in ("h1", "h2", "h3", "h4", "h5", "h6"):
            self._heading = int(tag[1])
            self._heading_text = []
        elif tag == "a" and a.get("href"):
            self.links.append(a["href"])
        elif tag == "img":
            self.images.append(a)
            self.resources.append(a.get("src", ""))
        elif tag in ("script", "iframe", "source", "video", "audio", "embed"):
            if tag == "script" and a.get("type", "").lower() == "application/ld+json":
                self._in_jsonld = True
                self._jsonld_buf = []
            if a.get("src"):
                self.resources.append(a["src"])
        if tag in ("script", "style", "noscript", "template"):
            self._skip += 1

    def handle_endtag(self, tag):
        if tag == "svg" and self._svg:
            self._svg -= 1
        if tag == "title":
            self.in_title = False
        elif tag in ("h1", "h2", "h3", "h4", "h5", "h6") and self._heading:
            self.headings.append((self._heading, " ".join("".join(self._heading_text).split())))
            self._heading = None
        if tag == "script" and self._in_jsonld:
            self.jsonld.append("".join(self._jsonld_buf))
            self._in_jsonld = False
        if tag in ("script", "style", "noscript", "template") and self._skip:
            self._skip -= 1

    def handle_data(self, data):
        if self._in_jsonld:
            self._jsonld_buf.append(data)
            return
        if self.in_title:
            self.title_parts.append(data)
        if self._heading:
            self._heading_text.append(data)
        if not self._skip:
            self.text_len += len(data.strip())

    @property
    def title(self) -> str:
        return " ".join("".join(self.title_parts).split())


# --------------------------------------------------------------------------- accès aux pages
class Response:
    def __init__(self, url, status, headers, body, chain):
        self.url, self.status, self.headers, self.body, self.chain = url, status, headers, body, chain

    @property
    def final_url(self):
        return self.chain[-1] if self.chain else self.url

    def text(self) -> str:
        ctype = self.headers.get("content-type", "")
        m = re.search(r"charset=([\w-]+)", ctype)
        try:
            return self.body.decode(m.group(1) if m else "utf-8", errors="replace")
        except LookupError:
            return self.body.decode("utf-8", errors="replace")


class _NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, *args, **kwargs):
        return None


class HttpSource:
    """Site déployé : requêtes polies, redirections suivies à la main pour mesurer les chaînes."""

    def __init__(self, base: str, delay: float = 0.4, timeout: float = 20.0):
        self.base = base.rstrip("/") + "/"
        self.delay, self.timeout = delay, timeout
        self._last = 0.0
        self.cache: dict[tuple[str, str], Response] = {}
        self.opener = urllib.request.build_opener(_NoRedirect)
        self.extra = {}
        bypass = os.environ.get("VERCEL_AUTOMATION_BYPASS_SECRET", "").strip()
        if bypass:
            self.extra["x-vercel-protection-bypass"] = bypass

    def _one(self, url: str, method: str) -> tuple[int, dict, bytes]:
        wait = self.delay - (time.monotonic() - self._last)
        if wait > 0:
            time.sleep(wait)
        self._last = time.monotonic()
        req = urllib.request.Request(url, method=method, headers={"User-Agent": UA, "Accept": "*/*", **self.extra})
        try:
            with self.opener.open(req, timeout=self.timeout) as r:
                body = r.read(5_000_000) if method == "GET" else b""
                return r.status, {k.lower(): v for k, v in r.headers.items()}, body
        except urllib.error.HTTPError as e:
            body = e.read(200_000) if method == "GET" else b""
            return e.code, {k.lower(): v for k, v in (e.headers or {}).items()}, body
        except Exception as e:  # réseau, TLS, délai
            return 0, {"x-erreur": f"{type(e).__name__}: {e}"[:200]}, b""

    def fetch(self, url: str, method: str = "GET") -> Response:
        key = (method, url)
        if key in self.cache:
            return self.cache[key]
        chain, cur = [], url
        for _ in range(6):
            status, headers, body = self._one(cur, method)
            for pause in (2, 5):  # coupure réseau ou erreur serveur transitoire : deux nouveaux essais
                if status not in (0, 502, 503, 504):
                    break
                time.sleep(pause)
                status, headers, body = self._one(cur, method)
            if status in (301, 302, 303, 307, 308) and headers.get("location"):
                cur = urllib.parse.urljoin(cur, headers["location"])
                chain.append(cur)
                continue
            break
        if method == "HEAD" and status in (403, 405, 501):
            return self.fetch(url, "GET")
        resp = Response(url, status, headers, body, chain)
        self.cache[key] = resp
        return resp


class DirSource:
    """Sortie de build statique : les URL du site sont résolues vers les fichiers du dossier."""

    def __init__(self, root: str, site_url: str):
        self.root = Path(root).resolve()
        self.base = site_url.rstrip("/") + "/"
        self.host = urllib.parse.urlsplit(self.base).netloc

    def _file(self, url: str) -> Path | None:
        parts = urllib.parse.urlsplit(url)
        if parts.netloc and parts.netloc != self.host:
            return None
        rel = urllib.parse.unquote(parts.path).lstrip("/")
        cands = [rel, rel.rstrip("/") + "/index.html", rel.rstrip("/") + ".html"] if rel else ["index.html"]
        for c in cands:
            p = (self.root / c).resolve()
            if p.is_file() and (p == self.root or self.root in p.parents):
                return p
        return None

    def fetch(self, url: str, method: str = "GET") -> Response:
        p = self._file(url)
        if p is None:
            return Response(url, 404, {}, b"", [])
        ctype = "text/html; charset=utf-8" if p.suffix == ".html" else ""
        return Response(url, 200, {"content-type": ctype}, p.read_bytes() if method == "GET" else b"", [])

    def html_urls(self) -> list[str]:
        urls = []
        for p in sorted(self.root.rglob("*.html")):
            rel = p.relative_to(self.root).as_posix()
            if rel == "404.html" or rel.startswith(("_", ".")):
                continue
            path = rel[: -len("index.html")] if rel.endswith("index.html") else rel[:-5]
            urls.append(urllib.parse.urljoin(self.base, path))
        return urls


# --------------------------------------------------------------------------- contrôle
class Checker:
    def __init__(self, src, expect: str, max_pages: int, max_links: int, external: bool):
        self.src, self.expect = src, expect
        self.max_pages, self.max_links, self.external = max_pages, max_links, external
        self.base = src.base
        self.host = urllib.parse.urlsplit(self.base).netloc
        self.issues: list[dict] = []
        self.pages: dict[str, dict] = {}
        self.facts: dict = {"version": VERSION, "cible": self.base, "attendu": expect,
                            "mode": "dossier" if isinstance(src, DirSource) else "url"}

    def add(self, sev: str, code: str, url: str, detail: str) -> None:
        self.issues.append({"gravite": sev, "code": code, "url": url, "detail": detail})

    def same_site(self, url: str) -> bool:
        return urllib.parse.urlsplit(url).netloc in ("", self.host)

    # robots.txt -------------------------------------------------------------
    def check_robots(self) -> tuple[urllib.robotparser.RobotFileParser | None, list[str]]:
        url = urllib.parse.urljoin(self.base, "/robots.txt")
        r = self.src.fetch(url)
        if r.status != 200:
            if self.expect == "indexable":
                self.add("alerte", "ROBOTS_ABSENT", url, f"robots.txt répond {r.status}")
            return None, []
        txt = r.text()
        rp = urllib.robotparser.RobotFileParser()
        rp.parse(txt.splitlines())
        sitemaps = re.findall(r"(?im)^\s*sitemap\s*:\s*(\S+)", txt)
        if self.expect == "indexable":
            if not rp.can_fetch("Googlebot", self.base):
                self.add("erreur", "ROBOTS_BLOQUE_TOUT", url, "Googlebot ne peut pas explorer la page d'accueil")
            if not sitemaps:
                self.add("alerte", "ROBOTS_SANS_SITEMAP", url, "aucune ligne Sitemap:")
        policy = []
        for token, editor, purpose in BOTS:
            policy.append({"robot": token, "editeur": editor, "finalite": purpose,
                           "accueil_autorise": rp.can_fetch(token, self.base)})
        self.facts["robots_ia"] = policy
        return rp, sitemaps

    # sitemap ----------------------------------------------------------------
    def read_sitemaps(self, declared: list[str]) -> list[str]:
        cands = declared or [urllib.parse.urljoin(self.base, p) for p in ("/sitemap-index.xml", "/sitemap.xml", "/sitemap_index.xml")]
        seen, urls, found = set(), [], False
        queue = list(cands)
        while queue and len(seen) < 50:
            sm = queue.pop(0)
            if sm in seen:
                continue
            seen.add(sm)
            loc = sm if isinstance(self.src, HttpSource) else urllib.parse.urljoin(self.base, urllib.parse.urlsplit(sm).path)
            r = self.src.fetch(loc)
            if r.status != 200:
                if declared:
                    self.add("erreur", "SITEMAP_INACCESSIBLE", sm, f"répond {r.status}")
                continue
            if re.search(rb"<!(DOCTYPE|ENTITY)", r.body[:4096], re.I):
                self.add("erreur", "SITEMAP_INVALIDE", sm, "DTD ou entité XML refusée (inutile dans un sitemap)")
                continue
            try:
                root = ET.fromstring(r.body)
            except ET.ParseError as e:
                self.add("erreur", "SITEMAP_INVALIDE", sm, f"XML invalide : {e}")
                continue
            found = True
            ns = {"s": "http://www.sitemaps.org/schemas/sitemap/0.9"}
            if root.tag.endswith("sitemapindex"):
                queue += [e.text.strip() for e in root.findall("s:sitemap/s:loc", ns) if e.text]
            else:
                urls += [e.text.strip() for e in root.findall("s:url/s:loc", ns) if e.text]
        if not found and self.expect == "indexable":
            self.add("erreur", "SITEMAP_ABSENT", self.base, "aucun sitemap lisible (robots.txt, /sitemap-index.xml, /sitemap.xml)")
        for u in urls:
            if urllib.parse.urlsplit(u).netloc != self.host:
                self.add("alerte", "SITEMAP_AUTRE_HOTE", u, f"URL hors de {self.host}")
        dups = [u for u, n in Counter(urls).items() if n > 1]
        for u in dups:
            self.add("alerte", "SITEMAP_DOUBLON", u, "URL listée plusieurs fois")
        self.facts["sitemap_urls"] = len(set(urls))
        return list(dict.fromkeys(urls))

    # page -------------------------------------------------------------------
    def check_page(self, url: str, from_sitemap: bool) -> None:
        r = self.src.fetch(url)
        info = {"statut": r.status, "sitemap": from_sitemap}
        self.pages[url] = info
        if self.expect == "noindex" and r.status in (401, 403):
            self.add("info", "ACCES_PROTEGE", url, f"répond {r.status} : protégé, donc non indexable")
            return
        if self.expect == "noindex" and r.chain and urllib.parse.urlsplit(r.final_url).netloc != self.host:
            self.add("info", "ACCES_PROTEGE", url, f"redirige vers {urllib.parse.urlsplit(r.final_url).netloc} (authentification) : non indexable")
            return
        if r.chain:
            info["redirections"] = r.chain
            if from_sitemap:
                self.add("erreur", "SITEMAP_REDIRECTION", url, f"redirige vers {r.final_url} : lister l'URL finale")
            if len(r.chain) > 1:
                self.add("alerte", "CHAINE_REDIRECTIONS", url, " → ".join(r.chain))
        if r.status != 200:
            sev = "erreur" if from_sitemap or r.status >= 500 or r.status == 0 else "alerte"
            self.add(sev, "STATUT_HTTP", url, f"répond {r.status} {r.headers.get('x-erreur', '')}".strip())
            return
        if "html" not in r.headers.get("content-type", "html"):
            return
        p = PageParser()
        try:
            p.feed(r.text())
        except Exception as e:  # HTML très dégradé
            self.add("alerte", "HTML_ILLISIBLE", url, str(e)[:120])
            return
        final = r.final_url
        robots_meta = ",".join(p.meta.get("robots", []) + p.meta.get("googlebot", [])).lower()
        x_robots = r.headers.get("x-robots-tag", "").lower()
        noindex = "noindex" in robots_meta or "noindex" in x_robots or "none" in robots_meta.split(",")
        info.update({"titre": p.title, "noindex": noindex})
        if self.expect == "noindex":
            if not noindex:
                self.add("erreur", "INDEXABLE_NON_PUBLIC", url,
                         "environnement non public indexable : ajouter X-Robots-Tag: noindex (ou meta robots) et une protection d'accès")
            return  # les autres règles ne concernent que les pages publiques
        if noindex:
            self.add("erreur" if from_sitemap else "alerte", "NOINDEX_INATTENDU", url,
                     f"noindex ({'en-tête' if 'noindex' in x_robots else 'meta'}) sur une page publique")
        # titre
        if not p.title:
            self.add("erreur", "TITRE_ABSENT", url, "<title> vide ou absent")
        elif len(p.title) > 65 or len(p.title) < 10:
            self.add("alerte", "TITRE_LONGUEUR", url, f"{len(p.title)} caractères : {p.title[:80]}")
        if p.titles > 1:
            self.add("alerte", "TITRE_MULTIPLE", url, f"{p.titles} balises <title>")
        # description
        desc = (p.meta.get("description") or [""])[0].strip()
        info["description"] = desc
        if not desc:
            self.add("alerte", "DESCRIPTION_ABSENTE", url, "meta description absente")
        elif len(desc) > 170 or len(desc) < 50:
            self.add("alerte", "DESCRIPTION_LONGUEUR", url, f"{len(desc)} caractères")
        # canonical
        if not p.canonicals:
            self.add("alerte", "CANONICAL_ABSENTE", url, "aucune balise canonical")
        else:
            if len(set(p.canonicals)) > 1:
                self.add("erreur", "CANONICAL_MULTIPLE", url, ", ".join(p.canonicals))
            can = p.canonicals[0]
            if not urllib.parse.urlsplit(can).scheme:
                self.add("alerte", "CANONICAL_RELATIVE", url, can)
            absolute = urllib.parse.urljoin(final, can)
            info["canonical"] = absolute
            if urllib.parse.urlsplit(absolute).netloc != self.host:
                self.add("erreur", "CANONICAL_AUTRE_HOTE", url, absolute)
            elif _norm(absolute) != _norm(final):
                if from_sitemap:
                    self.add("alerte", "SITEMAP_CANONICAL_DIFFERENTE", url, f"canonical → {absolute}")
                cr = self.src.fetch(absolute, "HEAD")
                if cr.status != 200 or cr.chain:
                    self.add("erreur", "CANONICAL_CIBLE_INVALIDE", url, f"{absolute} répond {cr.status}{' (redirigée)' if cr.chain else ''}")
        # structure
        h1 = [t for lvl, t in p.headings if lvl == 1]
        if len(h1) != 1:
            self.add("alerte", "H1_NOMBRE", url, f"{len(h1)} h1")
        if not p.lang:
            self.add("alerte", "LANG_ABSENT", url, "attribut lang absent sur <html>")
        if not p.meta.get("viewport"):
            self.add("alerte", "VIEWPORT_ABSENT", url, "meta viewport absente (mobile)")
        for key in ("og:title", "og:description", "og:image"):
            if not p.meta.get(key):
                self.add("info", "OPEN_GRAPH_INCOMPLET", url, f"{key} absent")
                break
        # JSON-LD
        types = []
        for block in p.jsonld:
            try:
                data = json.loads(block)
            except json.JSONDecodeError as e:
                self.add("erreur", "JSONLD_INVALIDE", url, f"JSON invalide : {e.msg} (ligne {e.lineno})")
                continue
            types += _ld_types(data)
            if not _has_context(data):
                self.add("alerte", "JSONLD_SANS_CONTEXTE", url, "@context schema.org absent")
        info["jsonld"] = sorted(set(types))
        # images et contenu mixte
        no_alt = [i.get("src", "")[:80] for i in p.images if "alt" not in i]
        if no_alt:
            self.add("alerte", "IMAGE_SANS_ALT", url, f"{len(no_alt)} image(s) sans attribut alt : {no_alt[0]}")
        if final.startswith("https://"):
            mixed = [s for s in p.resources if s.startswith("http://")]
            if mixed:
                self.add("erreur", "CONTENU_MIXTE", url, f"{len(mixed)} ressource(s) en http:// : {mixed[0][:100]}")
        # application monopage servie vide
        if p.text_len < 150 and len(p.headings) == 0:
            self.add("alerte", "CONTENU_DEPEND_JS", url,
                     "le HTML servi ne contient presque pas de texte : contenu invisible pour les robots qui n'exécutent pas JavaScript")
        # liens
        info["liens"] = []
        for href in p.links:
            if href.startswith(("mailto:", "tel:", "javascript:", "#", "data:", "sms:")):
                continue
            absu = urllib.parse.urljoin(final, href).split("#")[0]
            if absu.startswith(("http://", "https://")):
                info["liens"].append(absu)

    # liens ------------------------------------------------------------------
    def check_links(self) -> None:
        inbound: Counter = Counter()
        internal, external = set(), set()
        for url, info in self.pages.items():
            for l in info.get("liens", []):
                if self.same_site(l):
                    internal.add(l)
                    if l != url:
                        inbound[_norm(l)] += 1
                else:
                    external.add(l)
        checked = {_norm(u): i["statut"] for u, i in self.pages.items()}
        todo = [l for l in sorted(internal) if _norm(l) not in checked][: self.max_links]
        if len(internal) - len(checked) > self.max_links:
            self.add("info", "LIENS_NON_CONTROLES", self.base, f"limite de {self.max_links} liens internes atteinte")
        for l in todo:
            r = self.src.fetch(l, "HEAD")
            checked[_norm(l)] = r.status
        for url, info in self.pages.items():
            for l in set(info.get("liens", [])):
                st = checked.get(_norm(l))
                if st is not None and (st == 0 or st >= 400):
                    self.add("erreur", "LIEN_INTERNE_CASSE", url, f"{l} répond {st}")
        for url, info in self.pages.items():
            if info.get("sitemap") and info.get("statut") == 200 and _norm(url) != _norm(self.base) and inbound[_norm(url)] == 0:
                self.add("alerte", "PAGE_ORPHELINE", url, "aucun lien interne depuis les pages contrôlées")
        if self.external and isinstance(self.src, HttpSource):
            for l in sorted(external)[:100]:
                r = self.src.fetch(l, "HEAD")
                if r.status == 0 or r.status == 404 or r.status == 410 or r.status >= 500:
                    origin = next((u for u, i in self.pages.items() if l in i.get("liens", [])), self.base)
                    self.add("alerte", "LIEN_EXTERNE_CASSE", origin, f"{l} répond {r.status}")

    # transport (mode URL) --------------------------------------------------
    def check_transport(self) -> None:
        if not isinstance(self.src, HttpSource):
            return
        home = self.src.fetch(self.base)
        if self.base.startswith("https://") and home.status == 200 and self.expect == "indexable":
            if "strict-transport-security" not in home.headers:
                self.add("alerte", "HSTS_ABSENT", self.base, "en-tête Strict-Transport-Security absent")
        http = self.src.fetch("http://" + self.host + "/", "HEAD")
        if self.expect == "indexable" and not (http.chain and http.chain[-1].startswith("https://")):
            self.add("erreur", "HTTP_SANS_REDIRECTION", "http://" + self.host + "/", f"répond {http.status} sans redirection vers https")
        if self.expect == "indexable" and self.host.count(".") >= 1:
            other = self.host[4:] if self.host.startswith("www.") else "www." + self.host
            r = self.src.fetch(f"https://{other}/", "HEAD")
            if r.status == 200 and not r.chain:
                self.add("alerte", "HOTE_DOUBLON", f"https://{other}/", f"répond 200 sans rediriger vers {self.host} (contenu dupliqué)")
            elif r.chain and urllib.parse.urlsplit(r.chain[-1]).netloc != self.host:
                self.add("alerte", "HOTE_REDIRECTION", f"https://{other}/", f"redirige vers {r.chain[-1]}")
        self.check_agent_files()

    def align_host(self) -> None:
        """Si l'accueil désigne comme canonique la variante www/sans www, contrôler cette variante."""
        if not isinstance(self.src, HttpSource):
            return
        r = self.src.fetch(self.base)
        if r.status != 200:
            return
        p = PageParser()
        p.feed(r.text())
        if not p.canonicals:
            return
        can = urllib.parse.urlsplit(urllib.parse.urljoin(r.final_url, p.canonicals[0]))
        if can.netloc and can.netloc != self.host and can.netloc.removeprefix("www.") == self.host.removeprefix("www."):
            self.add("alerte", "HOTE_NON_CANONIQUE", self.base, f"l'accueil désigne {can.scheme}://{can.netloc}/ comme canonique : contrôle de cet hôte")
            self.base = f"{can.scheme}://{can.netloc}/"
            self.host = can.netloc
            self.src.base = self.base
            self.facts["cible"] = self.base

    def check_agent_files(self) -> None:
        if not isinstance(self.src, HttpSource):
            return
        r = self.src.fetch(urllib.parse.urljoin(self.base, "/llms.txt"))
        body = r.text().lstrip()[:200].lower() if r.status == 200 else ""
        real = r.status == 200 and not body.startswith(("<!doctype", "<html")) and "html" not in r.headers.get("content-type", "")
        self.facts["llms_txt"] = real
        if r.status == 200 and not real:
            self.add("alerte", "LLMS_TXT_FACTICE", r.url, "/llms.txt renvoie une page HTML (repli SPA), pas un fichier texte")
        elif real:
            txt = r.text()
            # mêmes règles que l'audit Lighthouse 13.8 « llms.txt » (agentic/llms-txt.js)
            missing = [m for m, ok in (("titre H1 « # … »", re.search(r"(?m)^[^\S\r\n]*#[^\S\r\n]+.+", txt)),
                                       ("liens Markdown [texte](url)", re.search(r"\[[^\[\]\r\n]+\]\([^)\r\n]+\)", txt)),
                                       ("au moins 50 caractères", len(txt) >= 50)) if not ok]
            if missing:
                self.add("alerte", "LLMS_TXT_NON_CONFORME", r.url, "manque : " + ", ".join(missing) + " (audit Lighthouse « llms.txt »)")
        probe = urllib.parse.urljoin(self.base, "/clair-seo-check-page-inexistante-7f3a")
        pr = self.src.fetch(probe)
        if pr.status == 200 and self.expect == "indexable":
            self.add("alerte", "SOFT_404", probe, "une adresse inexistante répond 200 : risque de pages vides indexées (renvoyer 404)")

    # orchestration ---------------------------------------------------------
    def run(self) -> None:
        self.align_host()
        _, declared = self.check_robots()
        if self.expect == "noindex":
            pages = [self.base]
            if isinstance(self.src, DirSource):
                pages = self.src.html_urls()[: self.max_pages]
            for u in pages:
                self.check_page(u, False)
            self.facts["pages"] = len(self.pages)
            return
        urls = self.read_sitemaps(declared)
        if isinstance(self.src, DirSource):
            listed = {_norm(u) for u in urls}
            for u in self.src.html_urls():
                if _norm(u) not in listed:
                    self.add("info", "PAGE_HORS_SITEMAP", u, "page générée absente du sitemap")
        listed = set(urls)
        if _norm(self.base) not in {_norm(u) for u in urls}:
            urls.insert(0, self.base)
        if len(urls) > self.max_pages:
            self.add("info", "PAGES_NON_CONTROLEES", self.base, f"{len(urls) - self.max_pages} URL du sitemap au-delà de --max-pages")
        for u in urls[: self.max_pages]:
            self.check_page(u, u in listed)
        self.check_links()
        self.check_transport()
        # doublons
        for field, code in (("titre", "TITRE_DOUBLON"), ("description", "DESCRIPTION_DOUBLON")):
            groups = defaultdict(list)
            for u, i in self.pages.items():
                if i.get(field) and not i.get("noindex"):
                    groups[i[field]].append(u)
            for val, us in groups.items():
                if len(us) > 1:
                    self.add("alerte", code, us[0], f"identique sur {len(us)} pages : {', '.join(us[1:4])}")
        self.facts["pages"] = len(self.pages)

    def report(self) -> dict:
        counts = Counter(i["gravite"] for i in self.issues)
        return {"faits": self.facts, "compteurs": {s: counts.get(s, 0) for s in SEVERITIES},
                "problemes": sorted(self.issues, key=lambda i: (SEVERITIES.index(i["gravite"]), i["code"], i["url"])),
                "pages": {u: {k: v for k, v in i.items() if k != "liens"} for u, i in self.pages.items()}}


def _norm(u: str) -> str:
    s = urllib.parse.urlsplit(u)
    return f"{s.scheme}://{s.netloc}{s.path.rstrip('/') or '/'}{'?' + s.query if s.query else ''}"


def _ld_types(data) -> list[str]:
    out = []
    if isinstance(data, list):
        for d in data:
            out += _ld_types(d)
    elif isinstance(data, dict):
        t = data.get("@type")
        out += t if isinstance(t, list) else ([t] if t else [])
        for k in ("@graph", "mainEntity", "itemListElement"):
            if k in data:
                out += _ld_types(data[k])
    return [str(x) for x in out]


def _has_context(data) -> bool:
    if isinstance(data, list):
        return all(_has_context(d) for d in data) if data else False
    return isinstance(data, dict) and "schema.org" in json.dumps(data.get("@context", ""))


def to_markdown(rep: dict, new_keys: set | None = None) -> str:
    f, c = rep["faits"], rep["compteurs"]
    lines = [f"## Contrôle SEO CLAIR — {f['cible']}",
             f"Mode {f['mode']}, attendu **{f['attendu']}**, {f.get('pages', 0)} page(s) contrôlée(s), "
             f"sitemap : {f.get('sitemap_urls', '—')} URL, llms.txt : {'oui' if f.get('llms_txt') else 'non ou non contrôlé'}.",
             f"**{c['erreur']} erreur(s), {c['alerte']} alerte(s), {c['info']} info(s)**"
             + (f" — {len(new_keys)} nouvelle(s) par rapport à la référence" if new_keys is not None else ""), ""]
    probs = [p for p in rep["problemes"] if p["gravite"] != "info"]
    if probs:
        lines += ["| Gravité | Code | URL | Détail |", "|---|---|---|---|"]
        for p in probs[:80]:
            mark = " 🆕" if new_keys is not None and _key(p) in new_keys else ""
            lines.append(f"| {p['gravite']}{mark} | `{p['code']}` | {p['url']} | {p['detail'].replace('|', '/')[:160]} |")
        if len(probs) > 80:
            lines.append(f"\n… {len(probs) - 80} autre(s) dans le rapport JSON.")
    if f.get("robots_ia"):
        blocked = [b["robot"] for b in f["robots_ia"] if not b["accueil_autorise"]]
        lines += ["", f"Robots d'IA et de recherche bloqués sur l'accueil : {', '.join(blocked) if blocked else 'aucun'}."]
    return "\n".join(lines) + "\n"


def _key(p: dict) -> str:
    return f"{p['code']}|{_norm(p['url'])}"


def main(argv=None) -> int:
    ap = argparse.ArgumentParser(description="Contrôle SEO/GEO déterministe CLAIR")
    g = ap.add_mutually_exclusive_group(required=True)
    g.add_argument("--url", help="URL de base du site déployé")
    g.add_argument("--dir", help="dossier de sortie du build statique")
    ap.add_argument("--site-url", help="URL publique du site (obligatoire avec --dir)")
    ap.add_argument("--expect", choices=("indexable", "noindex"), default="indexable")
    ap.add_argument("--max-pages", type=int, default=60)
    ap.add_argument("--max-links", type=int, default=300)
    ap.add_argument("--external", action="store_true", help="contrôler aussi les liens externes (100 max)")
    ap.add_argument("--delay", type=float, default=0.4, help="secondes entre deux requêtes (mode URL)")
    ap.add_argument("--baseline", help="rapport JSON de référence : seules les erreurs nouvelles font échouer")
    ap.add_argument("--json", help="écrire le rapport JSON ici")
    ap.add_argument("--md", help="écrire le résumé Markdown ici")
    ap.add_argument("--warn-only", action="store_true", help="ne jamais échouer")
    a = ap.parse_args(argv)
    if a.dir and not a.site_url:
        ap.error("--site-url est obligatoire avec --dir")
    src = HttpSource(a.url, delay=a.delay) if a.url else DirSource(a.dir, a.site_url)
    ck = Checker(src, a.expect, a.max_pages, a.max_links, a.external)
    ck.run()
    rep = ck.report()
    new_keys = None
    errors = [p for p in rep["problemes"] if p["gravite"] == "erreur"]
    if a.baseline and Path(a.baseline).is_file():
        base = json.loads(Path(a.baseline).read_text())
        known = {_key(p) for p in base.get("problemes", [])}
        new_keys = {_key(p) for p in rep["problemes"] if p["gravite"] != "info"} - known
        errors = [p for p in errors if _key(p) in new_keys]
        rep["nouveaux"] = sorted(new_keys)
    md = to_markdown(rep, new_keys)
    if a.json:
        Path(a.json).write_text(json.dumps(rep, ensure_ascii=False, indent=1))
    if a.md:
        Path(a.md).write_text(md)
    summary = os.environ.get("GITHUB_STEP_SUMMARY")
    if summary:
        with open(summary, "a", encoding="utf-8") as fh:
            fh.write(md)
    c = rep["compteurs"]
    print(f"{rep['faits']['cible']} : {c['erreur']} erreur(s), {c['alerte']} alerte(s), {c['info']} info(s)"
          + (f", {len(errors)} erreur(s) nouvelle(s)" if new_keys is not None else ""))
    for p in errors[:30]:
        print(f"  ERREUR {p['code']} {p['url']} — {p['detail']}")
    return 0 if a.warn_only or not errors else 1


if __name__ == "__main__":
    sys.exit(main())
