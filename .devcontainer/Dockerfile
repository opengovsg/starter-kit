FROM mcr.microsoft.com/devcontainers/javascript-node:5-26-trixie@sha256:294bebcbbc229249a8eb0867cf305e82aee9c307e95d46b02518c3335a663b51

# Installs the pnpm version pinned in package.json#packageManager.
# Done here because the non-root container user can't write corepack shims to /usr/local/bin.
ENV COREPACK_ENABLE_DOWNLOAD_PROMPT=0
RUN corepack enable

# [Optional] Uncomment this section to install additional OS packages.
# RUN apt-get update && export DEBIAN_FRONTEND=noninteractive \
#     && apt-get -y install --no-install-recommends <your-package-list-here>
