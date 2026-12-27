#!/bin/sh
# Builds every game and publishes the site to the gh-pages branch, which GitHub Pages serves.
set -e
cd "$(dirname "$0")/.."
tool/bazel build //site
out="$PWD/bazel-bin/site/site"
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
cp -R "$out/." "$work/site"
chmod -R u+w "$work/site"
touch "$work/site/.nojekyll"

export GIT_INDEX_FILE="$work/index"
git --work-tree="$work/site" add -A -f .
tree=$(git write-tree)
git fetch -q origin gh-pages 2>/dev/null && parent=$(git rev-parse FETCH_HEAD) || parent=""
if [ -n "$parent" ] && [ "$(git rev-parse "$parent^{tree}")" = "$tree" ]; then
  echo "Nothing changed since the last publish."
  exit 0
fi
commit=$(git commit-tree "$tree" ${parent:+-p "$parent"} -m "Publish $(git rev-parse --short HEAD)")
git push origin "$commit:refs/heads/gh-pages"
