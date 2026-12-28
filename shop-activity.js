export const ACTIVITY_SPHERES = [
  {
    id: "teams",
    label: "Команды и острова",
    note: "Разные деятельности между собой не суммируются.",
    items: [
      { id: "hunt_4", label: "Посещение: 4 охоты / охраны / дозора / патруля", pearls: 1, min: 1, max: 20 },
      { id: "cobweb_2", label: "Посещение: 2 паутинника", pearls: 1, min: 1, max: 20 },
      { id: "host_2", label: "Проведение: 2 командных урока / игры / лекции", pearls: 1, min: 1, max: 20 },
      { id: "bday_4", label: "Сбор: 4 поздравления с днём рождения", pearls: 1, min: 1, max: 20 },
    ],
  },
  {
    id: "combat",
    label: "Боевая сфера",
    note: "Посещение, проведение и участие в турнирах.",
    items: [
      { id: "train_visit", label: "Посещение тренировки / активного бега (1)", pearls: 1, min: 1, max: 20 },
      { id: "run_host", label: "Проведение активного бега (2)", pearls: 1, min: 1, max: 20 },
      { id: "train_host", label: "Проведение тренировки (3)", pearls: 1, min: 1, max: 20 },
      { id: "tourney_host", label: "Проведение турнира (4)", pearls: 1, min: 1, max: 20 },
      { id: "tourney_clan", label: "Участие в племенном турнире (2–6)", pearls: 2, min: 2, max: 6 },
      { id: "tourney_inter", label: "Участие в межплеменном турнире (2–10)", pearls: 2, min: 2, max: 10 },
    ],
  },
  {
    id: "resources",
    label: "Сдача ресурсов и баффов",
    note: "Редкие баффы при одобрении проверяются персоналом.",
    items: [
      { id: "coral_1", label: "1 коралл / водоросль на ПУ", pearls: 1, min: 1, max: 30 },
      { id: "sleep_2", label: "2 водоросли на сон", pearls: 1, min: 1, max: 30 },
      { id: "feather_1", label: "1 синее перо", pearls: 2, min: 1, max: 20 },
      { id: "buff_skill_full", label: "Бафф на навыки (не использован)", pearls: 4, min: 4, max: 20 },
      { id: "buff_skill_mid", label: "Бафф на навыки (>50%)", pearls: 2, min: 2, max: 10 },
      { id: "buff_growth_full", label: "Бафф на рост (не использован)", pearls: 2, min: 2, max: 10 },
    ],
  },
  {
    id: "creative",
    label: "Творчество",
    note: "Для вилок выбирай базовое значение и корректируй кнопками + / −.",
    items: [
      { id: "costume_1", label: "Костюм на 1 стадию", pearls: 1, min: 1, max: 10 },
      { id: "costume_simple", label: "Простой костюм (<40% кота, 3+ стадии)", pearls: 2, min: 2, max: 3 },
      { id: "costume_complex", label: "Сложный костюм (>50% кота, 3+ стадии)", pearls: 3, min: 3, max: 4 },
      { id: "bg_draw", label: "Отрисовка фона (2–6)", pearls: 2, min: 2, max: 6 },
      { id: "blog_cover", label: "Шапка для блога (2–6)", pearls: 2, min: 2, max: 6 },
      { id: "art_item", label: "Предмет / клон (остров или команда)", pearls: 1, min: 1, max: 10 },
    ],
  },
];
