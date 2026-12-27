# Plan implementacji (Beta)

Realizuj etapy wyłącznie w podanej kolejności. Każdy etap musi kończyć się działającą, klikalną aplikacją uruchamianą komendą `npm run dev` bez błędów TypeScript i budowania Vite.

## Etap 1: Szkielet aplikacji Electron i siatka walki 8x8
- [x] Inicjalizacja projektu Electron + Vite + TypeScript (`strict: true`), pliku `.gitignore` (gotowego pod GitHub) oraz struktury folderów `electron/`, `src/core/`, `src/data/`, `src/render/`, `src/ui/`.
- [x] Konfiguracja okna aplikacji desktopowej (`1280x720`, ukryty domyślny pasek menu, `contextIsolation: true`, `nodeIntegration: false`) oraz skryptów `npm run dev` i `npm run build`.
- [x] Przeniesienie stałych z `docs/BALANCE.md` do `src/data/`.
- [x] Stworzenie rendererera Canvas 2D wyświetlającego planszę 8x8 z wyraźnymi współrzędnymi i figurami (bohaterowie + 3 typy jednostek z kodem liczebności np. `K3` i paskiem HP).
- [x] Faza rozstawienia jednostek gracza na rzędach 6–7 (kliknij jednostkę -> kliknij docelowe pole) oraz przycisk „Rozpocznij walkę”.

## Etap 2: Silnik walki, aury i Utility AI
- [x] Implementacja naprzemiennych tur (1 jednostka na turę) wraz z zasadą anty-spamu (brak dwóch ruchów z rzędu tą samą figurą, z wyjątkiem ostatniej żywej).
- [x] Podświetlanie zasięgu ruchu (niebieski), zasięgu ataku (czerwony) oraz pola aury 5x5 bohatera (złoty obrys).
- [x] Działanie wszystkich 3 aur bohaterów (Wódz, Bastion, Zielarz) i skalowanie statystyk ze staku.
- [x] Implementacja Utility AI z wagami z `docs/GDD.md`.
- [x] Ekran wyniku testowej walki (Zwycięstwo po śmierci wrogiego bohatera / Porażka po śmierci bohatera gracza + przycisk „Zagraj ponownie”).

## Etap 3: Mapa piętra i przejście do walki
- [x] Zdefiniowanie 3 szablonów map pięter (12x8 pól z górami, startem, 2 kupkami złota, 2 spawnerami, 2 wrogami i bossem).
- [x] Renderer Canvas dla mapy piętra z czytelnymi ikonami/symbolami obiektów i podglądem stanu armii oraz złota w HUD.
- [x] Poruszanie bohaterem po mapie (BFS omijający góry), zbieranie złota i jednorazowych spawnerów (z losowaniem typu jednostki na start runa).
- [x] Przechodzenie z mapy do walki po wejściu na wroga i powrót na mapę po zwycięstwie z zachowaniem aktualnego HP jednostek oraz usunięciem pokonanego wroga.

## Etap 4: Pętla Areny i Przystanek
- [x] Podłączenie ekranu Przystanku po pokonaniu Minibossa na Piętrze 1 i 2 (kupno posiłków z limitem, leczenie za złoto, przejście na kolejne piętro, ewakuacja ze 100% złota).
- [x] Podłączenie Piętra 3 i Bossa Ostatecznego (z jego pasywną aurą `+10% DMG`).
- [x] Obsługa pełnego rozliczenia złota: 30% przy śmierci, 100% przy ewakuacji, x2.0 przy wygranej Arenie oraz skalowanie Areny N.

## Etap 5: Zamek (Hub), meta-progresja i lokalny zapis `save.json`
- [x] Ekran Zamku jako punkt startowy aplikacji: wyświetlanie Skarbca, rozbudowa 4 budynków (Koszary, Tawerna, Kuźnia, Szpital) według kosztów z `docs/BALANCE.md`.
- [x] Wybór odblokowanego bohatera (Wódz, Bastion, Zielarz) i wybór odblokowanej Areny przed startem runa.
- [x] Podpięcie wszystkich bonusów z budynków do startowej armii, statystyk jednostek, mocy aur, limitów w Przystanku oraz leczenia po walce.
- [x] Automatyczny zapis i odczyt postępu Zamku do pliku `save.json` w `app.getPath('userData')` przez IPC (`electron/main.ts` + `electron/preload.ts`) + przycisk „Resetuj zapis” oraz „Wyjdź z gry” w menu Zamku.

## Etap 5.5: Menu startowe, sloty zapisu i autozapis wyprawy
- [x] Rozszerzenie formatu `save.json` do wersji `version: 2` (`lastSlotId`, 3 sloty zapisu z pełną serializacją aktywnej wyprawy na mapie lub Przystanku), automatyczna migracja zapisu z Etapu 5 do Slotu 1 oraz rozbudowa mostka IPC (`loadSlots`, `saveSlot`, `deleteSlot`, `resetAllSaves`, `quitApp`).
- [x] Ekran Menu startowego jako nowy punkt wejścia aplikacji: przyciski „Kontynuuj”, „Nowa gra” (wybór slotu 1–3 z potwierdzeniem nadpisania), „Wczytaj zapis” (podgląd 3 slotów, wczytywanie i usuwanie z potwierdzeniem) oraz „Wyjdź z gry”.
- [x] Autozapis aktywnego slotu po kluczowych zdarzeniach w Zamku i podczas wyprawy, ręczny przycisk „Zapisz grę” i „Menu główne” na ekranach Zamku, Mapy, Przystanku i Walki (z blokadą zapisu i potwierdzeniem powrotu podczas bitwy), reset pojedynczego slotu w Zamku oraz nieblokujące powiadomienia toast.
- [x] Aktualizacja `--smoke-test` w `electron/main.ts` pod Menu startowe („Nowa gra” i „Wczytaj zapis”).

## Etap 5.8: Oprawa graficzna, klimatyczny UI i silnik sprite'ów pod animacje
- [x] Manifest zasobów ze ścieżkami względnymi `./assets/...`, nieblokujący `AssetManager` z bezpiecznym fallbackiem Canvas/UI (zero błędów `console.error` przy brakujących plikach) oraz `SpriteSheetConfig` i silnik animacji proceduralnych/poklatkowych (`src/render/assets.ts`, `src/render/animator.ts`).
- [x] Pętla `requestAnimationFrame` dla siatki walki 8x8: teksturowana kamienna arena z winietą, pulsujące aury gracza i Arcywroga, modele postaci z cieniem i odbiciem wrogów, animacje oddychania (idle), płynnego ruchu, doskoku wręcz, pocisków dystansowych (Elf, Zielarz, Arcywróg), błysku trafienia oraz unoszących się liczb (`-DMG` / `+HP`) zsynchronizowane z turą AI.
- [x] Pętla `requestAnimationFrame` dla mapy piętra 12x8: teksturowany teren, graficzne góry, złoto, spawnery z emblematem jednostki, obozy wrogów, wrota bossa z poświatą, animowana ścieżka BFS oraz płynny marsz modelu bohatera z podskokiem.
- [x] Klimatyczny interfejs dark fantasy mieszczący się w `1280x720` bez przewijania: Menu startowe z ilustracją tła, interaktywna panorama Zamku z 4 warstwami rozbudowywanych budynków (poziom 0 jako sylwetka/plac, poziomy 1–5 z odznaką, blaskiem i podświetleniem karty po kliknięciu), Przystanek z tłem obozu oraz wspólny komponent portretów jednostek i bohaterów.

## Etap 5.9: Symulator balansu AI, korekta trudności i dopracowanie interakcji UI
- [x] Bezgłowy symulator balansu AI (`scripts/simBalance.ts` + skrypt `npm run sim-balance`) rozgrywający po 100 pełnych wypraw dla 4 scenariuszy testowych z użyciem symetrycznego Utility AI i wypisujący tabelę statystyk w konsoli.
- [x] Korekta balansu i ekonomii w `docs/BALANCE.md`, `src/data/`, `src/core/` i UI: spawnery `+1` na wszystkich piętrach, skalowanie cen zakupów i leczenia w Przystanku, niższa podaż złota i premia wygranej `x1.5`, wzmocnienie wrogów na Piętrach 2–3 (zweryfikowane docelowymi przedziałami Win Rate w `npm run sim-balance`).
- [x] Podgląd pełnych statystyk w sekcji „Wybrana figura” oraz subtelne podświetlenie pola na planszy 8x8 po najechaniu kursorem na karty żywych jednostek i bohaterów w listach armii HUD walki (`src/ui/battleHud.ts`, `src/render/battleRenderer.ts`).
- [x] Połączenie budynku i jego etykiety w Zamku w jeden wspólny kontener interaktywny z jednoczesnym stanem `:hover` oraz poprawa rozmieszczenia wszystkich 4 etykiet na panoramie Zamku bez nachodzenia na sąsiednie budynki (`src/ui/castleScreen.ts`, `src/styles.css`).

## Etap 6: Budowanie instalatora Windows `.exe` i przygotowanie pod GitHub
- [x] Konfiguracja `electron-builder` w `package.json` dla targetu Windows (`nsis` — instalator z wyborem folderu oraz `portable` — pojedynczy plik `.exe`) ze skryptem `npm run dist:win`.
- [x] Weryfikacja poprawnego ładowania zasobów w zbudowanej wersji produkcyjnej (brak błędów ścieżek względnych i zapisu `save.json`).
- [x] Wygenerowanie krótkiego pliku `README.md` z opisem gry, instrukcją uruchomienia (`npm install`, `npm run dev`) oraz budowania instalatora (`npm run dist:win`) gotowego pod publikację na GitHubie.