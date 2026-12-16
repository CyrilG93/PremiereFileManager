#!/bin/bash
set -euo pipefail

# // Check the actual release ZIP when supplied, or the local installer during development.
project_root="$(cd "$(dirname "$0")/.." && pwd)"
if [[ $# -eq 1 ]]; then
    installer=$(unzip -p "$1" PremiereFileManager/install_macos.sh)
elif [[ $# -eq 0 ]]; then
    installer=$(cat "$project_root/install_macos.sh")
else
    echo "Usage: $0 [release.zip]" >&2
    exit 2
fi

# // A carriage return in the shebang makes macOS look for /bin/bash^M.
if [[ "$installer" == *$'\r'* || "${installer%%$'\n'*}" != '#!/bin/bash' ]]; then
    echo "Expected #!/bin/bash and Unix LF line endings in install_macos.sh" >&2
    exit 1
fi
bash -n <<< "$installer"
