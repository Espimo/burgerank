const criteria = (names, weights) => names.map((name, i) => ({ name, weight: weights[i] }));
const entries = rows => rows.map(([name, place, note, ratings], i) => ({ id: 'muestra-' + i, name, place, note, ratings }));

export const demos = [
  {
    slug: 'hamburguesas-madrid', author: 'La Ruta Burger', initials: 'RB', category: 'Gastronomía',
    title: 'Mis hamburguesas de Madrid', description: 'Un ranking para los que piden doble carne y se fijan en el pan.',
    scale: 5, image: '/burger.webp', color: 'food', unit: 'Hamburguesa', updated: '2026-12-17',
    criteria: criteria(['Pan', 'Jugosidad de la carne', 'Salsas', 'Creatividad', 'Presentación'], [20, 40, 15, 15, 10]),
    entries: entries([
      ['La Doble de Chamberí', 'Plancha Norte · Local ficticio', 'Bordes crujientes, centro jugoso y una salsa ácida que equilibra el queso.', [5, 5, 4, 4, 5]],
      ['Smash de la Casa', 'Brasa de Barrio · Local ficticio', 'Pan blando y buena carne. La presentación es sencilla.', [4, 5, 4, 3, 4]],
      ['La Ahumada', 'Patio Smash · Local ficticio', 'La salsa ahumada manda. Buena opción si prefieres sabores intensos.', [4, 4, 5, 4, 3]]
    ]),
    campaign: { brand: 'Salsa Roja', copy: 'Ketchup para quienes siempre piden un poco más.', from: '01/01/2027', to: '31/03/2027' },
    metrics: [428, 63, 24]
  },
  {
    slug: 'auriculares', author: 'Banco de Pruebas', initials: 'BP', category: 'Tecnología',
    title: 'Auriculares para todos los días', description: 'Sonido, silencio y comodidad después de varias horas de uso.',
    scale: 10, image: '/headphones.webp', color: 'tech', unit: 'Auricular', updated: '2026-12-17',
    criteria: criteria(['Sonido', 'Cancelación', 'Comodidad', 'Autonomía', 'Controles'], [35, 25, 20, 10, 10]),
    entries: entries([
      ['Nimbo ANC', 'Modelo ficticio', 'Buen aislamiento y sonido equilibrado.', [9, 9, 8, 8, 7]],
      ['Tempo Fold', 'Modelo ficticio', 'Cómodos en viajes y fáciles de plegar.', [8, 7, 9, 8, 7]],
      ['Trazo Air', 'Modelo ficticio', 'Autonomía larga y un perfil de audio ligero.', [7, 7, 8, 9, 8]]
    ]),
    metrics: [267, 38, 0]
  },
  {
    slug: 'zapatillas-futsal', author: 'Fondo de Pista', initials: 'FP', category: 'Futsal',
    title: 'Zapatillas para pista cubierta', description: 'Probadas en giros, frenadas y partidos de futsal.',
    scale: 5, image: '/court.webp', color: 'sport', unit: 'Zapatilla', updated: '2026-12-17',
    criteria: criteria(['Agarre', 'Comodidad', 'Control de balón', 'Estabilidad', 'Durabilidad'], [35, 25, 20, 10, 10]),
    entries: entries([
      ['Pista Uno', 'Modelo ficticio', 'Agarre y estabilidad para los cambios de dirección.', [5, 4, 5, 5, 4]],
      ['Giro Sala', 'Modelo ficticio', 'Cómodas desde el primer partido.', [4, 5, 4, 4, 4]],
      ['Sala Control', 'Modelo ficticio', 'Contacto directo con el balón y suela firme.', [4, 3, 5, 4, 4]]
    ]),
    metrics: [192, 29, 0]
  }
];
