# PID mapa · stihnu to?

Osobní webová aplikace nad otevřenými daty Pražské integrované dopravy – **https://pid.yey.cz**

- **Linka a okolí** – podle polohy a čísla linky najde nejbližší zastávky s odjezdy a ukáže, jestli spoj pěšky stihnete.
- **Navigace na zastávku** – odpočet do odjezdu, pěší trasa, otevření v Mapy.cz / Google Maps.
- **Živá vozidla** – všechny vozy v mapě (nebo jen zadaná linka) se šipkou směru; po kliknutí cílová stanice, zpoždění, další zastávky a trasa spoje.
- **Spojení** – vyhledání nejrychlejšího spojení na cílovou adresu, tlačítko **Sdílet cestu** (popis + odkaz, který otevře stejné spojení).
- **Jedu tímto spojem** – po nástupu (i když aplikace hlásila „nestihnete“) ukazuje příští zastávky, zpoždění a odpočet do zvolené výstupní zastávky.

Celá aplikace je jeden soubor `index.html` (Leaflet, bez sestavování). Jde nainstalovat jako aplikace (PWA): na iPhonu Safari → Sdílet → Přidat na plochu, na Androidu Chrome → Instalovat aplikaci.

## Data a poděkování
- Jízdní řády, odjezdy, polohy vozidel a vyhledávání spojení: [Transitous](https://transitous.org) (MOTIS API) – [zdroje dat](https://transitous.org/sources/), mezi nimi otevřená data [PID](https://pid.cz/o-systemu/opendata/).
- Mapové podklady: © [OpenStreetMap](https://www.openstreetmap.org/copyright), volitelně © Seznam.cz (Mapy.cz).

## Nastavení
V horní části skriptu v `index.html` (`CONFIG`):
- `MAPY_API_KEY` – volitelný klíč z developer.mapy.com (mapa a našeptávač adres Mapy.cz),
- `CONTACT` – kontakt na provozovatele (vyžaduje Transitous).

## Licence
MIT
- **3D model Prahy** – tlačítko 🏙 přepne mapu do 3D nad modelem budov, terénem a základní mapou IPR Praha (ArcGIS Maps SDK for JavaScript, načte se až po zapnutí); živá vozidla, poloha, trasy spojení i jízdy se přenášejí do 3D.
- **Střední Čechy** – celé území PID (Praha + Středočeský kraj): mimo Prahu delší časové okno odjezdů (2 h), okruh až 5 km a automatické rozšíření, vozidla už od menšího přiblížení, hledání adres podle výřezu mapy.
