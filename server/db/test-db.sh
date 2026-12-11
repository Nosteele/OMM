#!/bin/sh
# Creates omm_test as a copy of the freshly seeded omm database, for `dotnet test`.
set -e
psql -v ON_ERROR_STOP=1 -U "$POSTGRES_USER" -d postgres -c "create database omm_test template omm"
