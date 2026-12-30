ARG SOCLE_DEBIAN
FROM ${SOCLE_DEBIAN}
# Paquets pris dans l'archive datée de Debian : la même construction donne les mêmes versions.
RUN printf 'Types: deb\nURIs: http://snapshot.debian.org/archive/debian/20261218T000000Z\nSuites: trixie trixie-updates\nComponents: main\nCheck-Valid-Until: no\nSigned-By: /usr/share/keyrings/debian-archive-keyring.pgp\n\nTypes: deb\nURIs: http://snapshot.debian.org/archive/debian-security/20261218T000000Z\nSuites: trixie-security\nComponents: main\nCheck-Valid-Until: no\nSigned-By: /usr/share/keyrings/debian-archive-keyring.pgp\n' > /etc/apt/sources.list.d/debian.sources \
 && apt-get -o Acquire::Retries=5 update \
 && apt-get -o Acquire::Retries=5 install -y --no-install-recommends python3-minimal libpython3-stdlib poppler-utils tesseract-ocr tesseract-ocr-fra tesseract-ocr-eng tesseract-ocr-osd \
 && apt-get clean && find /var/lib/apt/lists -type f -delete
COPY deploy/sur-site/ocr/serveur.py /app/serveur.py
USER 1000:1000
ENV OMP_THREAD_LIMIT=1 PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1
EXPOSE 8090
CMD ["python3", "-I", "/app/serveur.py"]
