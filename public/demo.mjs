const names = (ru, kk, en) => ({ ru, kk, en });
const node = (id, x, y, ru, kk, en) => ({ id, floor: 'f1', x, y, name: names(ru, kk, en) });
const edge = (id, from, to, width, length, options = {}) => ({
  id, from, to, width, length, kind: 'corridor', handrails: true, tactile: true, ...options
});

export const demoPlan = {
  floors: [{ id: 'f1', label: names('1 этаж', '1-қабат', 'Floor 1') }],
  rooms: [
    { id: 'reading-room', floor: 'f1', contour: [
      { x: 8, y: 12 }, { x: 33, y: 12 }, { x: 33, y: 28 }, { x: 28, y: 28 }, { x: 28, y: 38 }, { x: 8, y: 38 }
    ],
      name: names('Читальный зал', 'Оқу залы', 'Reading room') },
    { id: 'book-collection', floor: 'f1', x: 36, y: 12, width: 27, height: 26,
      name: names('Книжный фонд', 'Кітап қоры', 'Book collection') },
    { id: 'service-desk', floor: 'f1', x: 68, y: 12, width: 24, height: 26,
      name: names('Информация', 'Ақпарат', 'Information') }
  ],
  nodes: [
    node('entry', 15, 76, 'Главный вход', 'Бас кіреберіс', 'Main entrance'),
    node('hall', 42, 76, 'Холл', 'Дәліз', 'Lobby'),
    node('main', 42, 46, 'Главный проход', 'Бас өткел', 'Main passage'),
    node('side', 75, 76, 'Боковой проход', 'Бүйір өткел', 'Side passage'),
    node('turn', 75, 46, 'Северный коридор', 'Солтүстік дәліз', 'North corridor'),
    node('desk', 75, 26, 'Стойка информации', 'Ақпарат үстелі', 'Information desk'),
    node('restroom', 20, 46, 'Доступный туалет', 'Қолжетімді дәретхана', 'Accessible restroom'),
    node('exit', 89, 76, 'Запасной выход', 'Қосалқы шығу', 'Secondary exit')
  ],
  edges: [
    edge('entrance-ramp', 'entry', 'hall', 130, 12, { kind: 'ramp' }),
    edge('main-hall', 'hall', 'main', 120, 10),
    edge('main-turn', 'main', 'turn', 115, 12, { waypoints: [{ x: 52, y: 44 }, { x: 69, y: 44 }] }),
    edge('side-hall', 'hall', 'side', 140, 19),
    edge('side-turn', 'side', 'turn', 130, 14),
    edge('turn-desk', 'turn', 'desk', 120, 8),
    edge('to-restroom', 'main', 'restroom', 95, 9),
    edge('to-exit', 'side', 'exit', 84, 8, { kind: 'stairs', tactile: false })
  ]
};

export const demos = [
  {
    id: 'demo-library', demo: true, category: 'library', icon: 'book', color: 'mint',
    title: names('Городская библиотека', 'Қалалық кітапхана', 'City Library'),
    address: names('Алматы · Центр', 'Алматы · Орталық', 'Almaty · City centre'),
    description: names('Тихое место для чтения и учёбы. Начните у главного входа или выберите другую точку на плане.',
      'Оқуға және білім алуға арналған тыныш орын. Бас кіреберістен бастаңыз немесе жоспардан басқа нүктені таңдаңыз.',
      'A quiet place to read and study. Start at the main entrance or choose another point on the floor plan.'),
    center: [76.944, 43.246], schematic: [41, 42],
    features: ['stepFree', 'ramp', 'handrails', 'tactile', 'restroom']
  },
  {
    id: 'demo-clinic', demo: true, category: 'clinic', icon: 'health', color: 'blue',
    title: names('Городская поликлиника', 'Қалалық емхана', 'City Clinic'),
    address: names('Алматы · Бостандыкский район', 'Алматы · Бостандық ауданы', 'Almaty · Bostandyq district'),
    description: names('Найдите вход, стойку информации и доступный туалет.', 'Кіреберісті, ақпарат үстелін және қолжетімді дәретхананы табыңыз.',
      'Find the entrance, information desk and accessible restroom.'),
    center: [76.924, 43.231], schematic: [28, 68],
    features: ['stepFree', 'ramp', 'handrails', 'restroom']
  },
  {
    id: 'demo-museum', demo: true, category: 'museum', icon: 'museum', color: 'lilac',
    title: names('Музей города', 'Қала музейі', 'City Museum'),
    address: names('Алматы · Медеуский район', 'Алматы · Медеу ауданы', 'Almaty · Medeu district'),
    description: names('Спланируйте визит в музей и посмотрите, как пройти к стойке информации.',
      'Музейге баруды жоспарлап, ақпарат үстеліне қалай жетуге болатынын қараңыз.',
      'Plan a museum visit and see how to reach the information desk.'),
    center: [76.966, 43.258], schematic: [68, 30],
    features: ['stepFree', 'tactile', 'restroom']
  }
].map(place => ({ ...place, plan: place.id === 'demo-library' ? demoPlan : {
  ...demoPlan, edges: demoPlan.edges.map(edge => ({
    ...edge,
    kind: edge.kind === 'ramp' && !place.features.includes('ramp') ? 'corridor' : edge.kind,
    tactile: edge.tactile && place.features.includes('tactile'),
    handrails: edge.handrails && place.features.includes('handrails')
  }))
} }));
