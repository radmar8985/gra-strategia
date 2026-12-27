# Bohaterzy Mrocznej Krainy

Turowa gra strategiczna roguelite 2D dla systemu Windows, łącząca eksplorację mapy (w stylu *Heroes of Might and Magic*), trzyetapową strukturę wyprawy (*roguelite*) oraz taktyczne bitwy na siatce 8×8 z szachowym warunkiem zwycięstwa — pokonanie wrogiego bohatera natychmiast kończy walkę.

## Pętla rozgrywki

1. **Zamek (Hub):** trwała baza meta-progresji. Wydawaj bezpieczne złoto ze Skarbca na rozbudowę czterech budynków (**Koszary**, **Tawerna**, **Kuźnia**, **Szpital**), wybieraj odblokowanego bohatera (**Wódz**, **Bastion**, **Zielarz**) i poziom Areny, a następnie wyrusz na wyprawę.
2. **Wyprawa (3 Piętra):** na każdej planszy 12×8 zbieraj złoto do plecaka, odwiedzaj jednorazowe spawnery wzmacniające armię i toruj sobie drogę przez wrogie oddziały aż do Minibossa (Piętra 1–2) lub Bossa Ostatecznego — Arcywroga (Piętro 3).
3. **Przystanek:** po pokonaniu Minibossa na Piętrze 1 i 2 możesz dokupić posiłki, uleczyć całą armię, ruszyć na kolejne piętro lub bezpiecznie ewakuować się do Zamku ze 100% złota z plecaka.
4. **Walka taktyczna 8×8:** rozstaw bohatera i staki jednostek (Krasnoludy, Elfowie, Asasyni), wykorzystuj pasywną aurę 5×5 bohatera i wykonuj naprzemienne ruchy z zasadą anty-spamu (ta sama figura nie może ruszyć się dwa razy z rzędu, chyba że została sama). Zwycięstwo na Piętrze 3 daje premię **×1.5** do zdobytego złota i odblokowuje kolejną Arenę; śmierć bohatera zwraca do Skarbca **30%** złota z plecaka.

## Jak pobrać i zagrać (Windows)

1. Przejdź do zakładki **Releases** po prawej stronie repozytorium na GitHubie i wybierz najnowsze wydanie.
2. Pobierz jedną z dwóch wersji dla systemu Windows:
   - **Instalator (`Setup.exe`)** — klasyczny instalator z możliwością wyboru folderu instalacji oraz utworzenia skrótu na pulpicie i w menu Start.
   - **Wersja przenośna (`Portable.exe`)** — pojedynczy plik wykonywalny gotowy do uruchomienia bez instalacji.
3. **Uwaga dotycząca Windows SmartScreen:** gra jest projektem niezależnym i nie jest podpisana płatnym certyfikatem kodu, dlatego system Windows może wyświetlić niebieski ekran ochronny *„System Windows ochronił ten komputer”*. Aby uruchomić grę, kliknij **„Więcej informacji”**, a następnie **„Uruchom mimo to”**.

## Sterowanie i zapis stanu gry

- **Obsługa gry:** w całości za pomocą myszy (lewy przycisk myszy):
  - **Mapa piętra:** kliknij docelowe pole, aby wyznaczyć najkrótszą ścieżkę i przemieścić bohatera.
  - **Walka 8×8 (rozstawienie):** kliknij jednostkę, a następnie wolne pole na dolnych dwóch rzędach; rozpocznij bitwę przyciskiem **„Rozpocznij walkę”**.
  - **Walka 8×8 (tura):** kliknij sojuszniczą figurę, aby zobaczyć zasięg ruchu (niebieski), ataku (czerwony) oraz aurę bohatera (złoty obrys), a potem kliknij pole ruchu lub cel ataku. Najechanie na kartę jednostki w HUD podświetla ją na planszy.
- **Zapisy gry:** aplikacja obsługuje 3 niezależne sloty zapisu oraz automatyczny zapis postępu w Zamku i w trakcie wyprawy (na mapie i w Przystanku).
- **Lokalizacja pliku zapisu:** plik `save.json` przechowywany jest niezależnie od folderu instalacji gry w katalogu danych użytkownika systemu Windows:
  ```text
  %APPDATA%\bohaterzy-mrocznej-krainy\save.json
  ```

## Dla programistów

### Wymagania
- **Node.js** w wersji 20 lub nowszej (zalecane Node.js 22 LTS) oraz **npm**
- System **Windows** (do lokalnego budowania paczek `.exe`)

### Najważniejsze komendy

```bash
npm install
```
Instaluje zależności projektu (Electron, Vite, TypeScript, electron-builder).

```bash
npm run dev
```
Uruchamia serwer deweloperski Vite oraz okno Electrona z dostępnymi narzędziami deweloperskimi (`F12` / `Ctrl+Shift+I`) i panelem testowym (`F9`). W zbudowanych plikach `.exe` narzędzia deweloperskie i skrót `F9` są całkowicie wyłączone.

```bash
npm run verify
```
Wykonuje pełną weryfikację: sprawdzanie typów TypeScript (`tsc --noEmit`), budowanie produkcyjne (`npm run build`) oraz automatyczny smoke-test okna Electrona (`npm run smoke`).

```bash
npm run sim-balance
```
Uruchamia bezgłowy symulator balansu AI rozgrywający serie wypraw dla scenariuszy testowych i wypisujący statystyki w konsoli.

```bash
npm run dist
```
Buduje aplikację oraz tworzy w katalogu `release/` instalator Windows NSIS (`Setup.exe`) i wersję przenośną (`Portable.exe`). Do szybkiego testu rozpakowanej aplikacji bez tworzenia instalatora służy `npm run dist:dir`.
