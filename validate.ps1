#!/usr/bin/env pwsh
# Compatibility with .\validate.ps1 -Phase quick and positional phases.
param([string]$Phase)
$ErrorActionPreference = "Stop"
$python = if (Get-Command python -ErrorAction SilentlyContinue) { "python" } else { "python3" }
$options = @()
if ($PSBoundParameters.ContainsKey("Phase")) { $options += $Phase }
& $python (Join-Path $PSScriptRoot "validate.py") @options @args
exit $LASTEXITCODE
