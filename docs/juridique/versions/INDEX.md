# Versions antérieures des CGV et de la politique de confidentialité

Archive constituée le 30/12/2026 à partir de l'historique Git de `src/data/legal.ts`. **Aucun de ces textes n'est
en vigueur.** Ils servent à savoir quel texte s'appliquait à quel moment.

Règles de lecture :

- Un texte se désigne par **date + commit**. La date affichée ne suffit pas : plusieurs textes différents portent
  la date du 26/05/2026, et deux versions des CGV et trois de la politique portent celle du 28/11/2026.
- La date du commit n'est pas la date de mise en ligne. **À CONFIRMER** avec le journal des déploiements avant
  d'opposer une version à un client.
- L'inscription enregistre une case cochée, sans la version ni la date des CGV acceptées (constat dans le code).
  Le lien entre un client et une version doit donc être établi autrement : date de création du compte, facture.
- La mise en page Markdown est ajoutée ; les phrases sont celles du code source. Seule exception :
  dans `politique-confidentialite_2026-05-28_f98e7e6.md`, une adresse personnelle retirée du site depuis est masquée.
  Le texte complet reste dans Git (`git show f98e7e6:src/data/legal.ts`).
- Contrôle : `git show "<commit>:src/data/legal.ts" | shasum -a 256` doit donner l'empreinte du tableau.
- Les premières versions (27/05/2026) comportent des mentions d'éditeur provisoires ou erronées. Elles sont
  conservées telles quelles pour preuve.

Repères :

- `b871567` (28/11/2026) : première version des CGV et de la politique citant Anthropic et l'acceptation expresse.
- `7a0bbe1` (02/12/2026) : dernier texte avant l'arrêt des envois vers une intelligence artificielle externe.
- 30/12/2026 : ajout d'informations datées **avant** les textes. L'article 6 des CGV et la rubrique « Base légale »
  n'ont pas changé ; `tests/coupure-ia-textes.test.ts` le vérifie par empreinte.

## Conditions générales de vente

| Commit | Date du commit | Date affichée dans le texte | Fichier | SHA-256 du fichier source `src/data/legal.ts` |
|---|---|---|---|---|
| `b50301c` | 2026-05-27 | 2026-05-26 | [cgv_2026-05-27_b50301c.md](cgv_2026-05-27_b50301c.md) | `be59e92ac6a30090e056b8f74f97b1132d01eed577f93be4ac6f9bd6d55a355a` |
| `6fd2645` | 2026-05-27 | 2026-05-26 | [cgv_2026-05-27_6fd2645.md](cgv_2026-05-27_6fd2645.md) | `b67015c2fb0c8a778dd99cebaadf0361ec1ec6370e2b41cfd5ccdc043b1889f6` |
| `ae959de` | 2026-05-27 | 2026-05-26 | [cgv_2026-05-27_ae959de.md](cgv_2026-05-27_ae959de.md) | `f34aec18df609ee30361abbff811215c8ea45a55bd541437eff6dd5464c4ed3b` |
| `0278c32` | 2026-05-28 | 2026-05-26 | [cgv_2026-05-28_0278c32.md](cgv_2026-05-28_0278c32.md) | `441f0a4f2ac548ba10331d45b131365382311d944f86fa489fc8bdddcda028bb` |
| `630474f` | 2026-05-28 | 2026-05-26 | [cgv_2026-05-28_630474f.md](cgv_2026-05-28_630474f.md) | `eeab9fbedf9e1ae758c66c2b4cd8cdd1975b45548274cc98f5ee790b226fa300` |
| `f98e7e6` | 2026-05-28 | 2026-05-26 | texte identique à `cgv_2026-05-28_630474f.md` | `adbcb5a32a300343cf84c78f8f9a64a1d5fd961deaa510bfd37a55813f58b88e` |
| `65e1f95` | 2026-06-10 | 2026-05-26 | [cgv_2026-06-10_65e1f95.md](cgv_2026-06-10_65e1f95.md) | `c82492dc8b83f2c82bd4effc024e6740c153adef83133b2d7a468d6c0e1b2b16` |
| `417708f` | 2026-06-26 | 2026-05-26 | [cgv_2026-06-26_417708f.md](cgv_2026-06-26_417708f.md) | `639f1bfc74db68d53a8b06b5d8fd005d22ee843b41f5f36c77176a8020bf763d` |
| `a50572d` | 2026-09-15 | 2026-05-26 | texte identique à `cgv_2026-06-26_417708f.md` | `b437ff47a2a97b8890d75d24cbd3957a0f7aa00f49aaa6e4f2b32800a9fdc1a6` |
| `191e314` | 2026-09-15 | 2026-09-15 | [cgv_2026-09-15_191e314.md](cgv_2026-09-15_191e314.md) | `046c9f05b1b7f958be138c9ce1d845655ceea21dd3cfcd846aa4e26be6161eda` |
| `1799d45` | 2026-09-18 | 2026-09-15 | texte identique à `cgv_2026-09-15_191e314.md` | `f35682af2a7b881628f33cc3e043005b9dc2fb14509fc6d083b59bc8d6f6d66f` |
| `4aff73c` | 2026-09-19 | 2026-09-18 | [cgv_2026-09-19_4aff73c.md](cgv_2026-09-19_4aff73c.md) | `dda895b1962e459be00d246ddd63139690463a3901d33f0f60923377000035fe` |
| `7854e98` | 2026-09-20 | 2026-09-20 | [cgv_2026-09-20_7854e98.md](cgv_2026-09-20_7854e98.md) | `4993d3ce81f928f494a8e26fdda955af03ef960bb3ab0519b313239874973c3e` |
| `1ef27c3` | 2026-11-04 | 2026-09-20 | texte identique à `cgv_2026-09-20_7854e98.md` | `1c6627b04d12db296f509fe56bdb4a49487231c75884851ad8ed52d713773bcf` |
| `b871567` | 2026-11-28 | 2026-11-28 | [cgv_2026-11-28_b871567.md](cgv_2026-11-28_b871567.md) | `fe27443d47df5cb25218fe071388c3ad86bf1b0fb0c08efd8cbac49ed9034a1a` |
| `470cf20` | 2026-11-28 | 2026-11-28 | [cgv_2026-11-28_470cf20.md](cgv_2026-11-28_470cf20.md) | `17e7b12c16b03b26300ff4c7b3083cf28b69f376badd818805b5d22bd36f0262` |
| `b7bcc0c` | 2026-12-02 | 2026-11-28 | texte identique à `cgv_2026-11-28_470cf20.md` | `abe69de54e2937bf9b55d56be6cc28cd1798e4cbc19e333ee69c7ceea813f05e` |
| `7a0bbe1` | 2026-12-02 | 2026-11-28 | texte identique à `cgv_2026-11-28_470cf20.md` | `159f771eb24f39bdfd4e431270d0dc5e48f6238ffd95b9cc490e682ec3d68b91` |

## Politique de confidentialité

| Commit | Date du commit | Date affichée dans le texte | Fichier | SHA-256 du fichier source `src/data/legal.ts` |
|---|---|---|---|---|
| `b50301c` | 2026-05-27 | 2026-05-26 | [politique-confidentialite_2026-05-27_b50301c.md](politique-confidentialite_2026-05-27_b50301c.md) | `be59e92ac6a30090e056b8f74f97b1132d01eed577f93be4ac6f9bd6d55a355a` |
| `6fd2645` | 2026-05-27 | 2026-05-26 | [politique-confidentialite_2026-05-27_6fd2645.md](politique-confidentialite_2026-05-27_6fd2645.md) | `b67015c2fb0c8a778dd99cebaadf0361ec1ec6370e2b41cfd5ccdc043b1889f6` |
| `ae959de` | 2026-05-27 | 2026-05-26 | [politique-confidentialite_2026-05-27_ae959de.md](politique-confidentialite_2026-05-27_ae959de.md) | `f34aec18df609ee30361abbff811215c8ea45a55bd541437eff6dd5464c4ed3b` |
| `0278c32` | 2026-05-28 | 2026-05-26 | [politique-confidentialite_2026-05-28_0278c32.md](politique-confidentialite_2026-05-28_0278c32.md) | `441f0a4f2ac548ba10331d45b131365382311d944f86fa489fc8bdddcda028bb` |
| `630474f` | 2026-05-28 | 2026-05-26 | [politique-confidentialite_2026-05-28_630474f.md](politique-confidentialite_2026-05-28_630474f.md) | `eeab9fbedf9e1ae758c66c2b4cd8cdd1975b45548274cc98f5ee790b226fa300` |
| `f98e7e6` | 2026-05-28 | 2026-05-26 | [politique-confidentialite_2026-05-28_f98e7e6.md](politique-confidentialite_2026-05-28_f98e7e6.md) | `adbcb5a32a300343cf84c78f8f9a64a1d5fd961deaa510bfd37a55813f58b88e` |
| `65e1f95` | 2026-06-10 | 2026-05-26 | [politique-confidentialite_2026-06-10_65e1f95.md](politique-confidentialite_2026-06-10_65e1f95.md) | `c82492dc8b83f2c82bd4effc024e6740c153adef83133b2d7a468d6c0e1b2b16` |
| `417708f` | 2026-06-26 | 2026-05-26 | [politique-confidentialite_2026-06-26_417708f.md](politique-confidentialite_2026-06-26_417708f.md) | `639f1bfc74db68d53a8b06b5d8fd005d22ee843b41f5f36c77176a8020bf763d` |
| `a50572d` | 2026-09-15 | 2026-05-26 | texte identique à `politique-confidentialite_2026-06-26_417708f.md` | `b437ff47a2a97b8890d75d24cbd3957a0f7aa00f49aaa6e4f2b32800a9fdc1a6` |
| `191e314` | 2026-09-15 | 2026-09-15 | [politique-confidentialite_2026-09-15_191e314.md](politique-confidentialite_2026-09-15_191e314.md) | `046c9f05b1b7f958be138c9ce1d845655ceea21dd3cfcd846aa4e26be6161eda` |
| `1799d45` | 2026-09-18 | 2026-09-15 | texte identique à `politique-confidentialite_2026-09-15_191e314.md` | `f35682af2a7b881628f33cc3e043005b9dc2fb14509fc6d083b59bc8d6f6d66f` |
| `4aff73c` | 2026-09-19 | 2026-09-18 | [politique-confidentialite_2026-09-19_4aff73c.md](politique-confidentialite_2026-09-19_4aff73c.md) | `dda895b1962e459be00d246ddd63139690463a3901d33f0f60923377000035fe` |
| `7854e98` | 2026-09-20 | 2026-09-18 | texte identique à `politique-confidentialite_2026-09-19_4aff73c.md` | `4993d3ce81f928f494a8e26fdda955af03ef960bb3ab0519b313239874973c3e` |
| `1ef27c3` | 2026-11-04 | 2026-11-04 | [politique-confidentialite_2026-11-04_1ef27c3.md](politique-confidentialite_2026-11-04_1ef27c3.md) | `1c6627b04d12db296f509fe56bdb4a49487231c75884851ad8ed52d713773bcf` |
| `b871567` | 2026-11-28 | 2026-11-28 | [politique-confidentialite_2026-11-28_b871567.md](politique-confidentialite_2026-11-28_b871567.md) | `fe27443d47df5cb25218fe071388c3ad86bf1b0fb0c08efd8cbac49ed9034a1a` |
| `470cf20` | 2026-11-28 | 2026-11-28 | [politique-confidentialite_2026-11-28_470cf20.md](politique-confidentialite_2026-11-28_470cf20.md) | `17e7b12c16b03b26300ff4c7b3083cf28b69f376badd818805b5d22bd36f0262` |
| `b7bcc0c` | 2026-12-02 | 2026-11-28 | texte identique à `politique-confidentialite_2026-11-28_470cf20.md` | `abe69de54e2937bf9b55d56be6cc28cd1798e4cbc19e333ee69c7ceea813f05e` |
| `7a0bbe1` | 2026-12-02 | 2026-11-28 | [politique-confidentialite_2026-12-02_7a0bbe1.md](politique-confidentialite_2026-12-02_7a0bbe1.md) | `159f771eb24f39bdfd4e431270d0dc5e48f6238ffd95b9cc490e682ec3d68b91` |
