# PDF Reader — этап 1 реализации

## Реализовано в ветке аудита

- Добавлена закреплённая версия PDF.js 4.10.38.
- Локальный worker копируется из установленного пакета в public при запуске dev/build; внешний CDN не используется.
- Диалог импорта принимает PDF до 50 МБ на первом этапе.
- Исходный PDF хранится как Blob в отдельном IndexedDB object store bookFiles, отдельно от часто обновляемых метаданных книги.
- Версия IndexedDB повышена до 3; существующие записи книг сохраняются, создаются индексы по названию, автору, жанру и дате.
- PDF открывается в отдельном просмотрщике, не проходя через File.text() и не превращаясь в текстовые страницы.
- Общее число страниц берётся из PDF.js numPages.
- PDF.js получает локальный Blob через range transport и запрашивает фрагменты по 256 КБ; весь файл не копируется в один ArrayBuffer.
- Ошибка чтения диапазона прерывает загрузку PDF, а не передаёт в PDF.js пустые данные.
- Отрисовывается текущая страница в canvas; предыдущая render task отменяется при переключении.
- Добавлены масштабирование, ползунок и поле ввода номера страницы.
- Текущая страница и прогресс продолжают сохраняться через существующую модель библиотеки.

## Что пока не реализовано

- Миниатюры страниц и панель закладок/оглавления PDF.
- Автоматическое повышение лимита выше 50 МБ.
- Полная проверка на реальных PDF-файлах разных производителей и на Android-устройствах.

## Ограничения и безопасность

- Лимит 50 МБ — стартовый компромисс, а не максимальный размер PDF.js. Реальная переносимость зависит от памяти устройства, количества страниц, разрешения сканов и браузера.
- Просмотрщик не создаёт единый ArrayBuffer на весь PDF; PDF.js запрашивает диапазоны по мере необходимости. Отдельные фрагменты и буфер canvas всё равно занимают память, поэтому на слабых телефонах очень большие документы могут не открыться.
- Рендерится одна страница за раз, масштабирование ограничено диапазоном 50–250%, pixel ratio ограничен 2 для контроля памяти.
- Ошибка открытия не удаляет исходный файл из библиотеки.
- Парольные, повреждённые и нестандартные PDF должны проверяться на реальных примерах; пока это не считается полностью протестированным.

## Проверки перед слиянием

1. PDF на 1 страницу и документ на сотни страниц: сравнить счётчик с оригиналом.
2. Переход первой → последняя → произвольная страница → первая.
3. Изменение масштаба и размера экрана, включая мобильный браузер.
4. Закрытие и повторное открытие: восстановление текущей страницы.
5. PDF со сканами, смешанным текстом и изображениями.
6. Повреждённый и защищённый паролем PDF: контролируемая ошибка.
7. Повторное открытие документов: отсутствие зависших render task и worker.

OCR и потоковую обработку следует внедрять отдельными этапами после подтверждения стабильности базового просмотра.


## Последующие изменения аудита

- EPUB: каталог ZIP сначала читается без распаковки вложений. Распаковываются только container.xml, OPF, навигация/NCX и документы глав; изображения, шрифты и другие ресурсы не раздувают объём распаковки без необходимости.
- EPUB: общий предел распакованных данных 100 МБ применяется к реально извлечённым записям; лимит архива — 20 МБ, максимум 5000 записей.
- Поисковый индекс: миграция не строит весь триграммный индекс внутри одной блокирующей versionchange-транзакции. Версия БД 6 создаёт служебный маркер, после чего индекс пополняется фоновыми пакетами по 100 книг.
- Пока фоновое построение индекса не завершено, поиск использует безопасный обход метаданных книг; после завершения переключается на триграммный индекс.
- Реальные тесты больших EPUB/PDF и Android-устройств всё ещё необходимы; успешная сборка не заменяет проверку реальных файлов.


## Translation preparation — native text and OCR coordinates

- Added a page-layout extractor for native PDF.js text items. Text items are grouped into visual lines and assigned normalized page-relative boxes.
- Added an OCR layout normalizer for Tesseract word boxes. Words are grouped by block/paragraph/line, sorted in reading order, and stored as normalized top-left coordinates with confidence scores.
- The PDF reader now runs OCR page by page and compares recognized text with any native text layer. It keeps the better page-level extraction and stores both recognized text and structured line geometry in the local book metadata.
- OCR remains browser-side. The PDF itself is not uploaded to an OCR provider; Tesseract.js and the selected language data are fetched on demand from the configured public CDN. The reader offers language choices including Russian/English, Kazakh, Ukrainian, German, French, Spanish, Portuguese, Turkish, Arabic, Hindi, Kyrgyz and Chinese.
- Added unit tests for OCR grouping, coordinate normalization, native PDF.js layout extraction, a minimal real PDF.js document fixture, rotated pages and multi-column text.
- Added a positioned-text translation step that sends extracted page blocks through the existing translation pipeline while preserving block IDs and order.
- Added a conservative layout planner that estimates translated text fit within the original boxes, may reduce font size within a configured floor, and flags overflow, missing translations and overlapping source boxes for review.
- Added a page-pixel background assessment around every positioned text block. Uniform, light surroundings are only marked as candidates requiring visual approval; textured, transparent, edge-clipped or image-like surroundings are sent to manual review. The assessment is stored with OCR/layout metadata and shown in the PDF reader.
- PDF writer readiness now requires explicit human approval for every block background in addition to successful fit and collision checks. An automatic pixel score can never authorize source-text erasure.
- The planner does not enlarge boxes or paint over content. The background assessor does not erase or repaint pixels; it only identifies simple areas that might be suitable for a future reviewed redaction. These are quality gates for a future writer, not a PDF serializer.

## Important translation status

This is still the extraction and translation-layout preparation stage. It does **not yet export a translated PDF**. Translated text can now be associated with its original page coordinates and assessed for fit, but no text is erased or painted over. A safe writer must preserve embedded fonts, vector artwork, images, page boxes, rotations, annotations and reading order; scanned pages additionally need background-aware text removal and re-typesetting. Until those operations are implemented and validated on real documents, the source PDF remains untouched.

The application deliberately disables the ordinary archive-translation action for PDF files so users cannot mistake an unchanged PDF or a text extraction for a translated PDF. The PDF translation planner and background assessment are internal, tested building blocks and are not exposed as a finished export feature. The next implementation stage still needs a PDF writer that preserves original page resources and embedded fonts, plus a visual approval flow for redaction candidates. Scanned pages with textured paper or artwork will remain in manual review until background reconstruction is validated.


## OCR checkpoints for large scanned PDFs

- OCR now awaits an IndexedDB checkpoint write after each completed page; the original PDF Blob is not rewritten.
- Empty pages are stored as explicit page checkpoints, so the resume cursor does not repeatedly process them.
- An interrupted OCR run can resume by skipping pages already checkpointed, but only when the saved OCR language matches the selected language. Changing the OCR language starts a fresh pass to avoid mixing languages.
- Each checkpoint contains page-tagged recognized text, page geometry and text-block coordinates. The library persists it through the existing IndexedDB save path.
- The OCR loop waits for the IndexedDB write to finish before moving to the next page. A forced browser/device shutdown during the write can still lose that in-flight page; previously completed checkpoints remain. This does not create a translated PDF.
