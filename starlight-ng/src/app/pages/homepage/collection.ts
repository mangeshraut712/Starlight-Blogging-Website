// Original short fiction shipped with the app. Keep these separate from published posts.
export const collection = [
  {
    id: 'beacon',
    topic: 'Coast',
    title: 'The last light on the pier',
    intro: 'Everyone on the island knew the lighthouse was automatic. I was the only one who still took it dinner.',
    paragraphs: [
      'At six each evening I packed two steel boxes, one with rice and the other with whatever was left in the pan. I walked the length of the pier and sat on the step below the blue door.',
      'My mother had kept the light for thirty years. She could tell which boats were coming home from the sound of their engines. The day the men from the mainland came to fit the timer, she made them tea and asked if their machine could do that.',
      '“It only needs to know when it’s dark,” one of them said.',
      'The first winter after she died, I started hearing the boats too. A low knocking meant the brothers who brought in the crabs. A long whistle and a cough meant the ferry. I wrote the names in the margins of her old tide book.',
      'Last Thursday a boy came down the pier carrying a spoon. His father had told him there was a woman at the light who could teach him the names of boats.',
      'I opened the second box. Out in the channel, something small and stubborn was trying to start.',
    ]
  },
  {
    id: 'train',
    topic: 'Travel',
    title: 'A ticket to the next stop',
    intro: 'On the morning train, a stranger tried to buy the view from my window.',
    paragraphs: [
      'He offered me an orange first. When I shook my head he added two biscuits, a newspaper and a pencil sharpened at both ends.',
      '“We go past my house in four minutes,” he said.',
      'I moved across the aisle. He pressed his forehead to the glass. We passed a row of tailors, a field of blue tarpaulins, a little cricket match in which everyone seemed to be batting.',
      'He raised his hand. A yellow balcony flashed by. On it, an old man in a white vest was waving a towel.',
      '“Every morning?” I asked.',
      '“Since Monday. He’s learning to tell the time again.”',
      'The next morning I took the aisle seat. I brought two oranges.',
    ]
  },
  {
    id: 'letter',
    topic: 'Letters',
    title: 'Please forward in spring',
    intro: 'The envelope arrived in January, with instructions to wait for the first green leaf.',
    paragraphs: [
      'I put it between the pages of the biggest book in the house and carried the book to the windowsill. The tree outside was a small, entirely unpromising pear.',
      'My sister and I had once shared the room. She had claimed the bed by the window on the grounds that she was older. In return, I got first rights to any fruit that fell on the roof.',
      'In March I spotted a green point on a low branch. I opened the envelope carefully, using the blunt side of a butter knife.',
      'Inside was a drawing of a pear, cut into two unequal halves. The bigger half had my name on it. On the back she had written her train number and a date.',
      'I had six days to clear the books off her bed.',
    ]
  }
];
export type Story = typeof collection[number];
