// Extensions de la démonstration isolée, chargées une fois la base prête (src/demo/runtime.ts).
// Un module d'extension s'ajoute ici par un import ; il s'enregistre lui-même.
// Ce fichier n'existe que dans un build VITE_DEMO_BACKEND=1 : rien n'en part en production.
import './moteur'; // moteur d'analyse : lecture par règles des pièces déposées, six documents (docs/recette/DEMO_MOTEUR.md)
