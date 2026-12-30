"""Lecture de documents : texte de chaque page d'un PDF, et reconnaissance (Tesseract, français et anglais) des
pages sans texte et des images. Aucune connexion sortante, aucune copie conservée (dossier temporaire en mémoire).

POST /lire (corps = octets du fichier) -> {"pages":[{"page","texte","source":"texte"|"ocr","confiance"}]}
GET /sante -> 200.   Fichier refusé : 413 trop grand, 415 format, 422 illisible ou protégé. Lecture impossible : 500.
Les journaux ne contiennent ni nom, ni contenu.
"""
import json
import os
import re
import subprocess
import tempfile
from concurrent.futures import ThreadPoolExecutor
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

TAILLE_MAX = 50 * 1024 * 1024
PAGES_MAX = 2000
# Le worker attend 30 minutes au plus : au-delà, la pièce est refusée au lieu d'être lue à moitié.
PAGES_OCR_MAX = 300
LETTRES_MIN = 60
DELAI_PAGE_S = 180
SIGNATURES = {b"%PDF-": "pdf", b"\x89PNG\r\n\x1a\n": "image", b"\xff\xd8\xff": "image", b"II*\x00": "image", b"MM\x00*": "image"}

ouvriers = ThreadPoolExecutor(max(1, int(os.environ.get("OCR_OUVRIERS", "2"))))


class Refus(Exception):
    def __init__(self, statut, raison):
        super().__init__(raison)
        self.statut, self.raison = statut, raison


def lancer(*commande):
    return subprocess.run(commande, capture_output=True, timeout=DELAI_PAGE_S, check=True, stdin=subprocess.DEVNULL).stdout.decode("utf-8", "replace")


def nature(octets):
    if octets[:4] == b"RIFF" and octets[8:12] == b"WEBP":
        return "image"
    # Un PDF peut commencer par quelques octets parasites.
    if b"%PDF-" in octets[:1024]:
        return "pdf"
    return next((n for s, n in SIGNATURES.items() if octets.startswith(s)), None)


def lettres(texte):
    return sum(c.isalnum() for c in texte)


def texte_du_tsv(tsv):
    """Texte et confiance moyenne (pondérée par la longueur des mots) d'une sortie TSV de Tesseract."""
    lignes, cle_prec, poids, total = [], None, 0, 0.0
    for ligne in tsv.splitlines()[1:]:
        c = ligne.split("\t")
        if len(c) < 12 or c[0] != "5" or not c[11].strip():
            continue
        cle, paragraphe = tuple(c[1:5]), tuple(c[1:4])
        if cle != cle_prec:
            if cle_prec and paragraphe != cle_prec[:3]:
                lignes.append([])
            lignes.append([])
            cle_prec = cle
        lignes[-1].append(c[11])
        poids += len(c[11])
        total += max(0.0, float(c[10])) * len(c[11])
    return "\n".join(" ".join(m) for m in lignes), round(total / poids, 1) if poids else None


def reconnaitre(image):
    return texte_du_tsv(lancer("tesseract", image, "stdout", "-l", "fra+eng", "--psm", "1", "tsv"))


def reconnaitre_page(dossier, pdf, page, texte):
    base = os.path.join(dossier, f"p{page}")
    # 300 points par pouce pour un A4 : 3508 pixels au plus, quelle que soit la taille déclarée de la page.
    lancer("pdftoppm", "-f", str(page), "-l", str(page), "-singlefile", "-gray", "-scale-to", "3508", "-png", pdf, base)
    try:
        lu, confiance = reconnaitre(base + ".png")
    finally:
        os.unlink(base + ".png")
    # Page presque vide mais dotée d'un peu de vrai texte (« Page 3 ») : on garde le plus complet des deux.
    if lettres(texte) >= lettres(lu):
        return {"page": page, "texte": texte, "source": "texte", "confiance": None}
    return {"page": page, "texte": lu, "source": "ocr", "confiance": confiance}


def lire(octets):
    sorte = nature(octets)
    if not sorte:
        raise Refus(415, "format")
    with tempfile.TemporaryDirectory() as dossier:
        chemin = os.path.join(dossier, "f")
        with open(chemin, "wb") as f:
            f.write(octets)
        try:
            if sorte == "image":
                texte, confiance = ouvriers.submit(reconnaitre, chemin).result()
                return [{"page": 1, "texte": texte, "source": "ocr", "confiance": confiance}]
            nombre = int(re.search(r"^Pages:\s+(\d+)", lancer("pdfinfo", chemin), re.M).group(1))
            if nombre > PAGES_MAX:
                raise Refus(413, "pages")
            # -layout garde un libellé et son montant sur la même ligne ; les longs blancs ne servent à rien.
            textes = [re.sub(r" {3,}", "  ", t).strip("\n") for t in lancer("pdftotext", "-layout", "-enc", "UTF-8", chemin, "-").split("\f")]
        except (subprocess.CalledProcessError, AttributeError):
            raise Refus(422, "illisible") from None
        textes = (textes + [""] * nombre)[:nombre]
        a_lire = [i for i, t in enumerate(textes) if lettres(t) < LETTRES_MIN]
        if len(a_lire) > PAGES_OCR_MAX:
            raise Refus(413, "pages_scannees")
        pages = [{"page": i + 1, "texte": t, "source": "texte", "confiance": None} for i, t in enumerate(textes)]
        travaux = [(i, ouvriers.submit(reconnaitre_page, dossier, chemin, i + 1, textes[i])) for i in a_lire]
        try:
            for i, t in travaux:
                pages[i] = t.result()
        finally:
            for _, t in travaux:
                t.cancel()
            for _, t in travaux:
                if not t.cancelled():
                    t.exception()  # attend la fin avant l'effacement du dossier
        return pages


class Service(BaseHTTPRequestHandler):
    timeout = 60

    def repondre(self, statut, corps):
        donnees = json.dumps(corps, ensure_ascii=False).encode()
        self.send_response(statut)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(donnees)))
        self.end_headers()
        self.wfile.write(donnees)

    def do_GET(self):
        self.repondre(200 if self.path == "/sante" else 404, {})

    def do_POST(self):
        if self.path != "/lire":
            return self.repondre(404, {})
        try:
            taille = int(self.headers.get("Content-Length", ""))
        except ValueError:
            return self.repondre(411, {"erreur": "longueur"})
        if not 0 < taille <= TAILLE_MAX:
            return self.repondre(413, {"erreur": "taille"})
        try:
            octets = self.rfile.read(taille)
            if len(octets) != taille:
                raise Refus(400, "incomplet")
            pages = lire(octets)
        except Refus as r:
            return self.repondre(r.statut, {"erreur": r.raison})
        except Exception as e:  # le message peut citer le document : seul le type est gardé
            print(f"lecture impossible : {type(e).__name__}")
            return self.repondre(500, {"erreur": "lecture"})
        print(f"{len(pages)} page(s), dont {sum(p['source'] == 'ocr' for p in pages)} reconnue(s)")
        self.repondre(200, {"pages": pages})

    def log_message(self, *_):
        pass


if __name__ == "__main__":
    ThreadingHTTPServer(("0.0.0.0", 8090), Service).serve_forever()
