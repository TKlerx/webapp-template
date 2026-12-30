#!/usr/bin/env pwsh
param([string]$Path = "docs/runtime-credentials.md", [switch]$SelfTest)
$ErrorActionPreference = "Stop"
$python = if (Get-Command python -ErrorAction SilentlyContinue) { "python" } else { "python3" }
$options = @("--path", $Path)
if ($SelfTest) { $options += "--self-test" }
& $python (Join-Path $PSScriptRoot "validate_runtime_credentials.py") @options
exit $LASTEXITCODE
