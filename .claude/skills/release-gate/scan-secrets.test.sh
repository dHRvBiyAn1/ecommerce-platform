#!/usr/bin/env bash
# Run: bash .claude/skills/release-gate/scan-secrets.test.sh
here=$(cd "$(dirname "$0")" && pwd)
fail=0

# Scanner: each case is one commit in a throwaway repository. The key is assembled here, not real.
scan="$here/scan-secrets.sh"
key="AKIA$(printf 'A%.0s' {1..16})"
scan_case() { # expected-exit label setup-commands
  local dir got
  dir=$(mktemp -d)
  (
    cd "$dir" && git init -q . && git config user.email t@example.test && git config user.name t
    git config commit.gpgsign false
    git commit -q --allow-empty -m base && git tag base
    eval "$3"
    git add -Af . && git commit -q --allow-empty -m change
    bash "$scan" base >out.log 2>&1
    got=$?
    if grep -q "$key" out.log; then echo "FAIL: scanner printed the key: $2"; got=99; fi
    exit "$got"
  )
  got=$?
  rm -rf "$dir"
  [ "$got" -eq "$1" ] || { echo "FAIL: scanner expected $1, got $got: $2"; fail=1; }
}
scan_case 0 "clean file" 'echo hello >a.txt'
scan_case 1 "key in a path with a space" 'echo "k=$key" >"a b.txt"'
scan_case 1 "key at the top of a large file" '{ echo "$key"; seq 1 300000; } >big.txt'
scan_case 1 "key removed in a later commit" 'echo "$key" >a; git add a; git commit -qm one; echo ok >a'
scan_case 1 "key in a binary file" 'printf "\0\n%s\n" "$key" >a.bin'
scan_case 1 "key in a file marked -diff" 'echo "a.txt -diff" >.gitattributes; echo "$key" >a.txt'
scan_case 1 "key file outside src/test" 'mkdir -p deploy/test; echo x >deploy/test/PROD.PEM'
scan_case 1 "key file with an accented name" 'echo x >clé.pem'
scan_case 0 "test fixture key file" 'mkdir -p s/src/test; echo x >s/src/test/k.pem'

[ "$fail" -eq 0 ] && echo "scanner checks passed"
exit "$fail"
