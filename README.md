# 🎄 Новый год для Claude Code

Мод для терминала [Claude Code](https://claude.com/claude-code): снег, ёлка, гирлянда с обратным отсчётом до Нового года, салют и маскот в колпаке и с бородой Деда Мороза. Оформление включается само с 1 декабря по 14 января.

*English below.*

## Что внутри

- **Маскот на стартовом экране** в колпаке Санты и с бородой: моргает, оглядывается, машет лапкой, помпон покачивается.
- **Ёлка, которую наряжают ответы Claude.** Каждый ответ вешает игрушку случайного цвета и формы (шар, ★, ◆, ♥, ❄). Каждая пятая игрушка приносит подарок с новогодним предсказанием.
- **Гирлянда над строкой ввода** с отсчётом до Нового года, кнопками ёлки, снега и языка.
- **Снег** во всё окно в полноэкранном режиме; его сила настраивается от 0 до 100 %.
- **Салют** после каждого ответа и большой салют в полночь. Изредка через окно пролетает Санта на санях.
- **Русский и английский**: переключатель RUS/ENG меняет все тексты мода.

## Установка

Нужна свежая версия Claude Code с поддержкой модов (проверено на 2.1.335).

В строке ввода Claude Code в терминале:

```
/plugin install new-year --marketplace StasShkurdau/claude-new-year-mod
```

На вопрос `Add marketplace?` ответьте `y`, затем выберите область `user` (Enter).

Или из обычного терминала:

```
claude plugin install new-year --marketplace StasShkurdau/claude-new-year-mod
```

Удалить: `claude plugin uninstall new-year@claude-new-year-mod`.

## Команды

| Команда | Что делает |
|---|---|
| `/newyear` | показать или скрыть панель с большой ёлкой и подарками |
| `/newyear snow 0…100` | сила снега в процентах |
| `/newyear santa` | позвать Санту (в полноэкранном режиме или при открытой панели) |
| `/newyear lang ru` / `en` | язык мода |
| `/newyear off` / `on` | выключить или включить всё оформление |

Кнопки над строкой ввода: «🎄 Ёлка» открывает панель, «❅» меняет силу снега, «RUS/ENG» переключает язык.

---

## English

A New Year mod for the [Claude Code](https://claude.com/claude-code) terminal: snow, a tree that every answer from Claude decorates with an ornament of random colour and shape, a garland counting down to midnight, fireworks, presents with predictions, and the mascot in a Santa hat and beard on the welcome screen. It turns itself on from December 1 to January 14. Every text switches between Russian and English: the RUS/ENG button above the prompt or `/newyear lang en`.

Install, at the prompt of Claude Code in a terminal:

```
/plugin install new-year --marketplace StasShkurdau/claude-new-year-mod
```

Answer `y` to `Add marketplace?`, then pick the `user` scope. From a shell: `claude plugin install new-year --marketplace StasShkurdau/claude-new-year-mod`.

Commands: `/newyear` (the tree pane), `/newyear snow 0…100`, `/newyear santa`, `/newyear lang ru|en`, `/newyear off|on`.
