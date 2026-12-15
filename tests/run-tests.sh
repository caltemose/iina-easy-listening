#!/bin/sh
set -eu
CDPATH='' cd -P "$(dirname "$0")/.."
# Scope the offline OpenSSL config and scratch space to this process.
export TMPDIR="$PWD" OPENSSL_CONF="$PWD/tests/openssl-test.cnf"
exec node --test
