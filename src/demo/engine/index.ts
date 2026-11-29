// Moteur d'analyse de DÉMONSTRATION : fonctions pures, exécutables dans un navigateur et sous Node,
// sans réseau, sans clé, sans modèle. Voir docs/recette/DEMO_MOTEUR.md.
export { lirePiece, estImageNonLue, MENTION_IMAGE, MODELE_DEMO, SCHEMA_VERSION, type ExtractionDemo, type Lecture } from './lecture.ts';
export { synthese, MENTION_DEMO, type AnalyseDemo, type ContexteDossier, type CouvertureDemo, type PieceLue, type Synthese } from './synthese.ts';
export { rendus, type DossierRendu, type Rendu } from './rendus.ts';
export { creerWorkerDemo, brancherMoteurDemo, adapterFichiers, adapterSql, sha256, DELAIS_DEMO, type Delais, type Fichiers, type OptionsWorker, type SocleDemo, type Sql, type WorkerDemo } from './worker.ts';
