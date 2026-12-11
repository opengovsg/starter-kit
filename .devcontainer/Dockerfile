FROM mcr.microsoft.com/devcontainers/javascript-node:5-24-trixie@sha256:56a7d5570b644ed88c4ab3529f46bd662d656ebe9e73de06076af91a75fa8f3e

# Installs the pnpm version pinned in package.json#packageManager.
# Done here because the non-root container user can't write corepack shims to /usr/local/bin.
ENV COREPACK_ENABLE_DOWNLOAD_PROMPT=0
RUN corepack enable

# [Optional] Uncomment this section to install additional OS packages.
# RUN apt-get update && export DEBIAN_FRONTEND=noninteractive \
#     && apt-get -y install --no-install-recommends <your-package-list-here>
