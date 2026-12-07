#!/usr/bin/env python3
"""Écrit une feuille d'un classeur .xls (format binaire Excel 97-2003) en JSON, une ligne par rangée.
Usage : python3 scripts/lib/xls-csv.py fichier.xls "Nom de la feuille"   (nécessite le paquet xlrd)
Le pipeline Node (scripts/steps/cadre.js, prix de l'eau SISPEA) ne sait pas lire ce format."""
import json
import sys

import xlrd

classeur = xlrd.open_workbook(sys.argv[1], on_demand=True)
feuille = classeur.sheet_by_name(sys.argv[2])
sortie = sys.stdout
for r in range(feuille.nrows):
    sortie.write(json.dumps([c.value for c in feuille.row(r)], ensure_ascii=False))
    sortie.write('\n')
