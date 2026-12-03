/**
 * 各套教材的真实单元目录（外研社 / 冀教版）
 *
 * 数据来源：各版本现行教材目录（外研版三起 2024 新教材、冀教版三起 2024 新教材）。
 * 单元标题为课本原题，未做翻译改写。
 *
 * pool 取值：
 *   'pep:3-1'  → 复用人教版对应单元的主题词库（人教那 42 个单元本身就是主题词表）
 *   'school_things' → 引用 pools.js 里的同名主题
 *
 * key 格式：'年级-学期'，学期 1=上册，2=下册
 */
module.exports = {
  fltrp: {
    name: '外研版（三起）',
    org: '外语教学与研究出版社',
    note: '2024 新教材 · 三、四年级每册 6 个单元',
    sort: 2,
    books: {
      '3-1': [
        { no: 1, title: "Let's be friends!", pool: 'pep:3-1' },
        { no: 2, title: 'My school things', pool: 'school_things' },
        { no: 3, title: "It's a colourful world!", pool: 'pep:3-2' },
        { no: 4, title: 'Fun with numbers', pool: 'pep:3-4' },
        { no: 5, title: "We're family", pool: 'pep:4-4' },
        { no: 6, title: 'My sweet home', pool: 'home' }
      ],
      '3-2': [
        { no: 1, title: 'Animal friends', pool: 'pep:3-3' },
        { no: 2, title: 'Know your body', pool: 'body' },
        { no: 3, title: 'Yummy food', pool: 'pep:3-5' },
        { no: 4, title: "What's your hobby?", pool: 'pep:4-3' },
        { no: 5, title: 'What time is it?', pool: 'pep:4-5' },
        { no: 6, title: 'A great week', pool: 'pep:5-2' }
      ],
      '4-1': [
        { no: 1, title: 'I love sports', pool: 'sports' },
        { no: 2, title: 'Helping at home', pool: 'chores' },
        { no: 3, title: "What's the weather like?", pool: 'weather' },
        { no: 4, title: 'Wonderful seasons', pool: 'pep:5-3' },
        { no: 5, title: "Let's go!", pool: 'pep:6-2' },
        { no: 6, title: 'Find your way', pool: 'pep:6-1' }
      ],
      '4-2': [
        { no: 1, title: 'People at work', pool: 'jobs' },
        { no: 2, title: 'How do you feel today?', pool: 'pep:6-3' },
        { no: 3, title: "Everyone's got talent!", pool: 'talent' },
        { no: 4, title: 'Plant life', pool: 'plants' },
        { no: 5, title: 'School events', pool: 'school_events' },
        { no: 6, title: 'Cool clothes', pool: 'pep:4-2' }
      ]
    }
  },

  jeb: {
    name: '冀教版（三起）',
    org: '河北教育出版社',
    note: '2024 新教材 · 三、四年级每册 6 个单元',
    sort: 3,
    books: {
      '3-1': [
        { no: 1, title: 'Hello!', pool: 'pep:3-1' },
        { no: 2, title: 'My school', pool: 'pep:3-6' },
        { no: 3, title: 'Colours and letters', pool: 'pep:3-2' },
        { no: 4, title: 'My friends', pool: 'pep:3-1' },
        { no: 5, title: 'About me', pool: 'pep:5-1' },
        { no: 6, title: 'My family', pool: 'pep:4-4' }
      ],
      '3-2': [
        { no: 1, title: 'Food we like', pool: 'pep:3-5' },
        { no: 2, title: 'A healthy diet', pool: 'pep:5-6' },
        { no: 3, title: 'I can do it!', pool: 'pep:5-5' },
        { no: 4, title: 'On the farm', pool: 'pep:3-3' },
        { no: 5, title: 'At the zoo', pool: 'pep:3-3' },
        { no: 6, title: 'My day', pool: 'pep:4-5' }
      ],
      '4-1': [
        { no: 1, title: 'School life', pool: 'pep:3-6' },
        { no: 2, title: 'School rules', pool: 'rules' },
        { no: 3, title: 'Sports', pool: 'sports' },
        { no: 4, title: 'Jobs', pool: 'jobs' },
        { no: 5, title: 'Meet my family', pool: 'pep:4-4' },
        { no: 6, title: 'More about me', pool: 'pep:5-1' }
      ],
      '4-2': [
        { no: 1, title: 'I love nature!', pool: 'plants' },
        { no: 2, title: 'Weather', pool: 'weather' },
        { no: 3, title: 'Seasons', pool: 'pep:5-3' },
        { no: 4, title: 'Festivals and holidays', pool: 'pep:6-5' },
        { no: 5, title: 'My community', pool: 'community' },
        { no: 6, title: 'Safety first', pool: 'safety' }
      ]
    }
  }
};
