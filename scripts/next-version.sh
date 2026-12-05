#!/bin/sh
# Prints the version for the next release. VERSION holds the current line (e.g. 0.1.0):
# the first release of that line uses it as is, later ones bump the patch number (0.1.1, 0.1.2, ...).
# To start a new line, edit VERSION (e.g. 0.2.0). Needs the repository's tags (git fetch --tags).
set -eu
base=$(tr -d ' \n' < VERSION)
case "$base" in
  [0-9]*.[0-9]*.[0-9]*) ;;
  *) echo "VERSION must be MAJOR.MINOR.PATCH, got '$base'" >&2; exit 1 ;;
esac
if ! git rev-parse -q --verify "refs/tags/v$base" > /dev/null; then
  echo "$base"
  exit 0
fi
line=${base%.*}
last=$(git tag -l "v$line.*" | sed 's/^v//' | sort -V | tail -n 1)
echo "$line.$((${last##*.} + 1))"
