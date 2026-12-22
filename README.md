# Bord

Bord digital și diagnoză auto în browser, prin adaptoare OBD2 (ELM327, STN). Adresa: https://obd.ionelul.com

## Ce face

- Bord configurabil: 16 tipuri de indicatoare, 21 de șabloane, 10 aspecte, culori proprii, ecran complet, mod oglindă, link de partajare.
- Diagnoză: erori memorate, în așteptare și permanente, condițiile de la apariție, pregătirea pentru emisii, testele interne ale motorului, scanarea modulelor pe CAN.
- Senzori standard, profiluri pentru peste 700 de modele, senzori proprii cu formulă, import de liste Torque.
- Fișiere de calculator în format ddt4all (JSON, XML, ZIP), aduse de utilizator: parametri cu nume, scriere doar pe biții parametrului, numai dacă versiunea se potrivește sau este confirmată.
- Înregistrări cu export CSV, consolă, ascultarea magistralei CAN.
- Funcționează fără internet după prima deschidere. Interfață în română și engleză.

## Conectare

| Adaptor | Cum |
|---|---|
| Bluetooth LE | Web Bluetooth |
| Bluetooth clasic, USB | Web Serial |
| Wi-Fi | `node bridge.mjs`, programul local din `public/` |

Merge în Chrome și Edge. Safari și Firefox nu au aceste interfețe. Pe iPhone, Bluetooth LE merge doar într-un browser cu Web Bluetooth, de exemplu Bluefy.

## Garduri

Toate comenzile trec prin `src/core/guard.ts`, inclusiv cele din consolă. Aplicația pornește în „Doar citire”. Scrierea cere nivelul Expert, mașina oprită, tensiune bună, copie a valorii vechi și confirmare valabilă o singură dată. Programarea modulelor și accesul securizat sunt blocate la orice nivel.

Aplicația a fost verificată cu un simulator, nu cu o mașină reală.

## Dezvoltare

```
npm install
npm run dev          # dezvoltare
npm test             # teste unitare
npm run test:e2e     # build și teste Playwright, pe portul 4327
npm run deploy       # build și publicare pe Cloudflare
```

`scripts/build-pages.mjs` scrie paginile statice, `sitemap.xml` și `robots.txt`. `scripts/build-sw.mjs` scrie service worker-ul.

## Date și licențe

- `tests/fixtures/ddt-vectors.json` conține valori aleatorii calculate cu ddt4all, ca referință pentru teste. Aplicația nu include cod sau baze de date din ddt4all.
- Profilurile din `public/data/profiles` provin de la contribuitorii [OBDb](https://github.com/OBDb), licență CC BY-SA 4.0, convertite în alt format.
- Descrierile codurilor din `public/data/dtc` provin din [OBDex](https://github.com/foerbsnavi/OBDex), CC0.
- Fonturile Barlow, B612 și DSEG au licența SIL Open Font License.
