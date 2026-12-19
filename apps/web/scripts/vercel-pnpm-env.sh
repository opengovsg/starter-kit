#!/usr/bin/env bash
set -euo pipefail

export PNPM_HOME="${HOME}/.local/share/pnpm"

# Install the native pnpm binary from the npm registry, verifying every tarball
# against a checksum committed in this repo before anything is extracted:
# - pnpm@<version> (the dist/ tree) against the packageManager sha512 in package.json
# - @pnpm/exe.<platform>@<version> (the binary) against its integrity in pnpm-lock.yaml
# Runs on every invocation, so nothing unverified from a previous run is reused.
# Every step checks its own status: callers like `source ... && turbo` turn off
# errexit inside the sourced script, so `set -e` alone would not stop on failure.
install_verified_pnpm() {
  local repo_root package_manager version expected_pnpm platform exe_pkg expected_exe dir

  repo_root="$(cd "$(dirname "${BASH_SOURCE[0]}")/../../.." && pwd)" || return 1

  package_manager="$(node -p 'require(process.argv[1]).packageManager' "${repo_root}/package.json")" || return 1
  if [[ ! "${package_manager}" =~ ^pnpm@([0-9]+\.[0-9]+\.[0-9]+)\+sha512\.([0-9a-f]{128})$ ]]; then
    echo "package.json packageManager must be pnpm@<x.y.z>+sha512.<hex>, got: ${package_manager}" >&2
    return 1
  fi
  version="${BASH_REMATCH[1]}"
  expected_pnpm="$(node -p 'Buffer.from(process.argv[1], "hex").toString("base64")' "${BASH_REMATCH[2]}")" || return 1

  case "$(uname -s)-$(uname -m)" in
    Linux-x86_64) platform="linux-x64" ;;
    Linux-aarch64 | Linux-arm64) platform="linux-arm64" ;;
    Darwin-x86_64) platform="darwin-x64" ;;
    Darwin-arm64) platform="darwin-arm64" ;;
    *)
      echo "Unsupported platform for pnpm bootstrap: $(uname -s)-$(uname -m)" >&2
      return 1
      ;;
  esac
  exe_pkg="@pnpm/exe.${platform}"
  expected_exe="$(awk -v key="  '${exe_pkg}@${version}':" '
    $0 == key { getline; if (match($0, /sha512-[A-Za-z0-9+\/]+=*/)) print substr($0, RSTART + 7, RLENGTH - 7); exit }
  ' "${repo_root}/pnpm-lock.yaml")" || return 1
  if [[ -z "${expected_exe}" ]]; then
    echo "No integrity for ${exe_pkg}@${version} in pnpm-lock.yaml" >&2
    return 1
  fi

  dir="$(mktemp -d)" || return 1
  curl -fsSL --retry 3 -o "${dir}/pnpm.tgz" "https://registry.npmjs.org/pnpm/-/pnpm-${version}.tgz" || return 1
  curl -fsSL --retry 3 -o "${dir}/exe.tgz" "https://registry.npmjs.org/${exe_pkg}/-/exe.${platform}-${version}.tgz" || return 1

  node -e '
    const { createHash } = require("node:crypto");
    const { readFileSync } = require("node:fs");
    const args = process.argv.slice(1);
    for (let i = 0; i < args.length; i += 2) {
      const [file, expected] = [args[i], args[i + 1]];
      const actual = createHash("sha512").update(readFileSync(file)).digest("base64");
      if (actual !== expected) {
        console.error(`Checksum mismatch for ${file}: expected sha512-${expected}, got sha512-${actual}`);
        process.exit(1);
      }
    }
  ' "${dir}/pnpm.tgz" "${expected_pnpm}" "${dir}/exe.tgz" "${expected_exe}" || return 1

  mkdir -p "${dir}/pnpm-pkg" "${dir}/exe-pkg" "${dir}/bin" || return 1
  tar -xzf "${dir}/pnpm.tgz" -C "${dir}/pnpm-pkg" || return 1
  tar -xzf "${dir}/exe.tgz" -C "${dir}/exe-pkg" || return 1
  # The executable expects the dist/ tree next to it.
  mv "${dir}/exe-pkg/package/pnpm" "${dir}/bin/pnpm" || return 1
  mv "${dir}/pnpm-pkg/package/dist" "${dir}/bin/dist" || return 1
  chmod +x "${dir}/bin/pnpm" || return 1
  rm -rf "${dir}/pnpm.tgz" "${dir}/exe.tgz" "${dir}/pnpm-pkg" "${dir}/exe-pkg"

  # Vercel prepends a broken npm-package placeholder at
  # $PNPM_HOME/.tools/pnpm/<version>/bin/pnpm. Use only the verified binary.
  export PATH="${dir}/bin:$(
    echo "${PATH}" | tr ':' '\n' | grep -v '/\.tools/pnpm/' | paste -sd: -
  )"

  if [[ "$(pnpm --version)" != "${version}" ]]; then
    echo "pnpm bootstrap failed (pnpm at $(command -v pnpm || echo missing))" >&2
    return 1
  fi
}

install_verified_pnpm || exit 1
unset -f install_verified_pnpm
