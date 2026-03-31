#!/bin/bash
echo "===================================="
echo "  COVITV 2 - Sistema de Reservas"
echo "===================================="
echo ""
echo "Instalando dependencias..."
npm install
echo ""
echo "Iniciando servidor..."
open http://localhost:3000 2>/dev/null
node server.js
