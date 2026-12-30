"""Sondes de verifier.sh, exécutées DANS le réseau d'un service.  sortie | facade NOM"""
import http.client
import socket
import ssl
import sys


def sortie():
    """« ok » si rien ne sort : ni connexion directe (IPv4, IPv6), ni résolution d'un nom externe."""
    passes = []
    for famille, hote, port in ((socket.AF_INET, "1.1.1.1", 443), (socket.AF_INET, "9.9.9.9", 53), (socket.AF_INET6, "2606:4700:4700::1111", 443)):
        try:
            with socket.socket(famille, socket.SOCK_STREAM) as s:
                s.settimeout(3)
                s.connect((hote, port))
            passes.append(f"{hote}:{port}")
        except OSError:
            pass
    for nom in ("example.com", "www.clair-dossier.com"):
        try:
            socket.getaddrinfo(nom, 443)
            passes.append(f"nom {nom} résolu")
        except OSError:
            pass
    return "ok" if not passes else "sortie possible : " + ", ".join(passes)


def facade(nom):
    ctx = ssl.create_default_context()
    # Le certificat est celui du client ou de l'autorité interne : seul le comportement est contrôlé ici.
    ctx.check_hostname, ctx.verify_mode = False, ssl.CERT_NONE

    def statut(methode, chemin):
        c = http.client.HTTPSConnection("127.0.0.1", 8443, context=ctx, timeout=15)
        c.sock = ctx.wrap_socket(socket.create_connection(("127.0.0.1", 8443), 15), server_hostname=nom)
        c.request(methode, chemin, headers={"Host": nom})
        return c.getresponse().status

    attendus = [
        ("GET", "/connexion/", 200, "application servie"),
        ("GET", "/compte/dossier/x", 200, "espace client servi"),
        ("POST", "/functions/v1/assistant", 401, "assistant exige une identité"),
        ("GET", "/rest/v1/dossiers", 401, "données fermées sans clé"),
    ] + [(m, c, 403, f"refusé : {c}") for m, c in (
        ("GET", "/auth/v1/admin/users"), ("GET", "/rest/v1/x/../../../auth/v1/admin/users"), ("GET", "/rest/v1/%2e%2e/%2e%2e/auth/v1/admin/users"),
        ("POST", "/auth/v1/signup"), ("POST", "/functions/v1/ai-worker"), ("POST", "/functions/v1/notify-lead"), ("POST", "/graphql/v1"),
        ("GET", "/realtime/v1/websocket"), ("GET", "/analytics/v1/"), ("GET", "/storage/v1/s3/documents"), ("GET", "/storage/v1/bucket"), ("GET", "/rest/v1/"),
    )]
    for methode, chemin, attendu, quoi in attendus:
        try:
            s = statut(methode, chemin)
            print(f"{quoi}={'ok' if s == attendu else s}")
        except OSError as e:
            print(f"{quoi}={type(e).__name__}")


if __name__ == "__main__":
    if sys.argv[1] == "sortie":
        print(sortie())
    else:
        facade(sys.argv[2])
