# Stimmen für die Sprachausgabe (Piper). Eigene, frühe Stufe: bleibt zwischen Deploys im Cache
# und liegt nicht im Repository. Ein fehlgeschlagener Download bricht den Build ab.
FROM node:22-alpine AS voices
WORKDIR /voices
RUN set -eu; \
    base=https://github.com/k2-fsa/sherpa-onnx/releases/download/tts-models; \
    for entry in \
      de_DE-thorsten-medium:50487d9c95fdf2191f31d2588569381063ba1591dcd4c7d4bdd30f12b2191714 \
      en_GB-alan-medium:a48d4017da0f77668b27bed63fe6e04dd64c6397e1fadad4f460efb0ef7c9012 \
      es_ES-davefx-medium:a3f6beb54a9cb893279f72978a22f807a4d9fc9c7848157b524d5cc7b7f58b22 \
      eu_ES-antton-medium:94ea0b459cc883913961f164f49a63d4d419394897ca6f9755f68eeeb1b06747; \
    do \
      file="vits-piper-${entry%%:*}.tar.bz2"; \
      wget -q -O "$file" "$base/$file"; \
      echo "${entry##*:}  $file" | sha256sum -c -; \
      tar xjf "$file"; \
      rm "$file"; \
    done

# sherpa-onnx braucht glibc, deshalb Debian statt Alpine
FROM node:22-slim

WORKDIR /app

COPY package*.json ./
RUN npm install --omit=dev

COPY --from=voices /voices /app/models

# Erst hier, damit sich ändernde Versionen die Schichten darüber nicht ungültig machen
ARG BUILD_VERSION=unknown
ENV BUILD_VERSION=$BUILD_VERSION

COPY . .

EXPOSE 3000

CMD ["npm", "start"]
