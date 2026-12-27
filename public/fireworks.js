export const fireworks = [
  { id: 'rose-pop', name: 'Rose Pop', file: 'Rose-Pop.png', colors: ['#ff177c', '#f8a5cb', '#ef1457'], turn: 14 },
  { id: 'blue-tide', name: 'Blue Tide', file: 'Blue-Tide.png', colors: ['#1cb9fb', '#5388ff', '#86f5df'], turn: -18 },
  { id: 'crimson-gold', name: 'Crimson Gold', file: 'Crimson-Gold.png', colors: ['#fc414b', '#ff7164', '#ffc55c'], turn: 10 },
  { id: 'golden-hour', name: 'Golden Hour', file: 'Golden-Hour.png', colors: ['#ffca31', '#ff9b1c', '#ffefaa'], turn: 22 },
  { id: 'mint-spark', name: 'Mint Spark', file: 'Mint-Spark.png', colors: ['#65df70', '#83f7af', '#40e8dd'], turn: -12 },
  { id: 'violet-bloom', name: 'Violet Bloom', file: 'Violet-Bloom.png', colors: ['#aa58f5', '#dca9ff', '#f968d2'], turn: 26 }
];

export const fireworkImage = effect => `./assets/fireworks/${effect.file}`;
