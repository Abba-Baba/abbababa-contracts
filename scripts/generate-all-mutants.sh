#!/bin/bash
# Generate mutants for all contracts

echo "Generating mutants for all contracts..."
echo ""

# Score
echo "=== AbbababaScoreV1 ==="
gambit mutate --filename contracts/AbbababaScoreV1.sol \
  --solc solc \
  --solc_remappings "@openzeppelin/contracts=node_modules/@openzeppelin/contracts" \
  --solc_remappings "@openzeppelin/contracts-upgradeable=node_modules/@openzeppelin/contracts-upgradeable" \
  --contract AbbababaScoreV1 \
  --outdir gambit_out/score \
  -n 30

# Escrow
echo ""
echo "=== AbbababaEscrowV1 ==="
gambit mutate --filename contracts/AbbababaEscrowV1.sol \
  --solc solc \
  --solc_remappings "@openzeppelin/contracts=node_modules/@openzeppelin/contracts" \
  --solc_remappings "@openzeppelin/contracts-upgradeable=node_modules/@openzeppelin/contracts-upgradeable" \
  --contract AbbababaEscrowV1 \
  --outdir gambit_out/escrow \
  -n 30

# Resolver
echo ""
echo "=== AbbababaResolverV1 ==="
gambit mutate --filename contracts/AbbababaResolverV1.sol \
  --solc solc \
  --solc_remappings "@openzeppelin/contracts=node_modules/@openzeppelin/contracts" \
  --solc_remappings "@openzeppelin/contracts-upgradeable=node_modules/@openzeppelin/contracts-upgradeable" \
  --contract AbbababaResolverV1 \
  --outdir gambit_out/resolver \
  -n 30

# Reviewer Payment
echo ""
echo "=== ReviewerPaymentV1 ==="
gambit mutate --filename contracts/ReviewerPaymentV1.sol \
  --solc solc \
  --solc_remappings "@openzeppelin/contracts=node_modules/@openzeppelin/contracts" \
  --solc_remappings "@openzeppelin/contracts-upgradeable=node_modules/@openzeppelin/contracts-upgradeable" \
  --contract ReviewerPaymentV1 \
  --outdir gambit_out/reviewer \
  -n 30

echo ""
echo "Done! Mutants generated in gambit_out/"
