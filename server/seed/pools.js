/**
 * 主题词库：外研社 / 冀教版单元用到的主题词表
 * 每个主题 8-12 个核心词，含音标、释义、例句
 *
 * 人教版那 42 个单元本身也是一套主题词库，在 books.js 里用 "pep:3-1" 的形式引用，
 * 这里只放人教没覆盖到的新主题，避免重复录入。
 */
module.exports = {
  /* ---------- 三年级 ---------- */
  school_things: {
    name: '学习用品',
    words: [
      { w: 'schoolbag', ipa: '/ˈskuːlbæɡ/', zh: '书包', ex: 'This is my schoolbag.' },
      { w: 'book', ipa: '/bʊk/', zh: '书', ex: 'Open your book, please.' },
      { w: 'pencil', ipa: '/ˈpensl/', zh: '铅笔', ex: 'I have a long pencil.' },
      { w: 'ruler', ipa: '/ˈruːlə/', zh: '尺子', ex: 'May I use your ruler?' },
      { w: 'eraser', ipa: '/ɪˈreɪzə/', zh: '橡皮', ex: 'Where is my eraser?' },
      { w: 'crayon', ipa: '/ˈkreɪən/', zh: '蜡笔', ex: 'I draw with a crayon.' },
      { w: 'pencil box', ipa: '/ˈpensl bɒks/', zh: '铅笔盒', ex: 'My pencil box is blue.' },
      { w: 'notebook', ipa: '/ˈnəʊtbʊk/', zh: '笔记本', ex: 'Write it in your notebook.' }
    ]
  },
  home: {
    name: '我的家',
    words: [
      { w: 'home', ipa: '/həʊm/', zh: '家', ex: 'Welcome to my home.' },
      { w: 'bedroom', ipa: '/ˈbedruːm/', zh: '卧室', ex: 'My bedroom is small.' },
      { w: 'kitchen', ipa: '/ˈkɪtʃɪn/', zh: '厨房', ex: 'Mum is in the kitchen.' },
      { w: 'bathroom', ipa: '/ˈbɑːθruːm/', zh: '浴室', ex: 'The bathroom is next to my room.' },
      { w: 'living room', ipa: '/ˈlɪvɪŋ ruːm/', zh: '客厅', ex: 'We watch TV in the living room.' },
      { w: 'bed', ipa: '/bed/', zh: '床', ex: 'My bed is near the window.' },
      { w: 'sofa', ipa: '/ˈsəʊfə/', zh: '沙发', ex: 'The cat is on the sofa.' },
      { w: 'garden', ipa: '/ˈɡɑːdn/', zh: '花园', ex: 'There are flowers in the garden.' }
    ]
  },
  body: {
    name: '身体部位',
    grammar: {
      title: '身体部位：This is / These are',
      explain: '介绍单数的身体部位用 This is my + 名词；介绍成双成对的部位用 These are my + 复数名词。',
      examples: ['This is my head.', 'These are my eyes.', 'Touch your nose, please.'],
      quiz: {
        q: '____ are my hands.',
        options: ['This', 'These', 'That'],
        answer: 1,
        explain: 'hands 是复数，指代复数事物要用 These are。'
      }
    },
    words: [
      { w: 'head', ipa: '/hed/', zh: '头', ex: 'Touch your head.' },
      { w: 'face', ipa: '/feɪs/', zh: '脸', ex: 'Wash your face.' },
      { w: 'eye', ipa: '/aɪ/', zh: '眼睛', ex: 'I have two eyes.' },
      { w: 'ear', ipa: '/ɪə/', zh: '耳朵', ex: 'My ears are small.' },
      { w: 'nose', ipa: '/nəʊz/', zh: '鼻子', ex: 'The dog has a big nose.' },
      { w: 'mouth', ipa: '/maʊθ/', zh: '嘴', ex: 'Open your mouth, please.' },
      { w: 'hand', ipa: '/hænd/', zh: '手', ex: 'Clap your hands.' },
      { w: 'foot', ipa: '/fʊt/', zh: '脚', ex: 'My left foot hurts.' }
    ]
  },

  /* ---------- 四年级 ---------- */
  sports: {
    name: '体育运动',
    words: [
      { w: 'sport', ipa: '/spɔːt/', zh: '运动', ex: 'My favourite sport is swimming.' },
      { w: 'football', ipa: '/ˈfʊtbɔːl/', zh: '足球', ex: 'We play football after school.' },
      { w: 'basketball', ipa: '/ˈbɑːskɪtbɔːl/', zh: '篮球', ex: 'He is good at basketball.' },
      { w: 'ping-pong', ipa: '/ˈpɪŋ pɒŋ/', zh: '乒乓球', ex: 'I play ping-pong with Dad.' },
      { w: 'badminton', ipa: '/ˈbædmɪntən/', zh: '羽毛球', ex: 'She likes badminton.' },
      { w: 'jump', ipa: '/dʒʌmp/', zh: '跳', ex: 'I can jump high.' },
      { w: 'run', ipa: '/rʌn/', zh: '跑', ex: 'Let us run on the playground.' },
      { w: 'team', ipa: '/tiːm/', zh: '队伍', ex: 'Our team wins the game.' }
    ]
  },
  chores: {
    name: '帮忙做家务',
    words: [
      { w: 'sweep', ipa: '/swiːp/', zh: '扫', ex: 'I sweep the floor.' },
      { w: 'wash', ipa: '/wɒʃ/', zh: '洗', ex: 'I wash the dishes.' },
      { w: 'clean', ipa: '/kliːn/', zh: '打扫', ex: 'Let us clean the table.' },
      { w: 'tidy', ipa: '/ˈtaɪdi/', zh: '整理', ex: 'Tidy your room, please.' },
      { w: 'cook', ipa: '/kʊk/', zh: '做饭', ex: 'Dad cooks dinner for us.' },
      { w: 'water', ipa: '/ˈwɔːtə/', zh: '浇水', ex: 'Water the flowers every day.' },
      { w: 'help', ipa: '/help/', zh: '帮助', ex: 'I help my mum at home.' },
      { w: 'rubbish', ipa: '/ˈrʌbɪʃ/', zh: '垃圾', ex: 'Put the rubbish in the bin.' }
    ]
  },
  weather: {
    name: '天气',
    words: [
      { w: 'weather', ipa: '/ˈweðə/', zh: '天气', ex: 'The weather is nice today.' },
      { w: 'sunny', ipa: '/ˈsʌni/', zh: '晴朗的', ex: 'It is sunny this morning.' },
      { w: 'rainy', ipa: '/ˈreɪni/', zh: '下雨的', ex: 'Take an umbrella on rainy days.' },
      { w: 'windy', ipa: '/ˈwɪndi/', zh: '有风的', ex: 'It is windy in autumn.' },
      { w: 'cloudy', ipa: '/ˈklaʊdi/', zh: '多云的', ex: 'The sky is cloudy.' },
      { w: 'snowy', ipa: '/ˈsnəʊi/', zh: '下雪的', ex: 'It is snowy in winter.' },
      { w: 'hot', ipa: '/hɒt/', zh: '热的', ex: 'It is hot in summer.' },
      { w: 'cold', ipa: '/kəʊld/', zh: '冷的', ex: 'It is cold outside.' }
    ]
  },
  jobs: {
    name: '职业',
    grammar: {
      title: '询问职业：What does he / she do?',
      explain: '问别人做什么工作用 What does he / she do?，回答用 He / She is a + 职业名词。',
      examples: ['What does your father do?', 'He is a doctor.', 'She is a teacher.'],
      quiz: {
        q: '— What ____ your mother do?  — She is a nurse.',
        options: ['do', 'does', 'is'],
        answer: 1,
        explain: '主语 your mother 是第三人称单数，助动词用 does。'
      }
    },
    words: [
      { w: 'job', ipa: '/dʒɒb/', zh: '工作', ex: 'What is your job?' },
      { w: 'teacher', ipa: '/ˈtiːtʃə/', zh: '教师', ex: 'My mother is a teacher.' },
      { w: 'doctor', ipa: '/ˈdɒktə/', zh: '医生', ex: 'The doctor helps sick people.' },
      { w: 'nurse', ipa: '/nɜːs/', zh: '护士', ex: 'A nurse works in a hospital.' },
      { w: 'driver', ipa: '/ˈdraɪvə/', zh: '司机', ex: 'My uncle is a bus driver.' },
      { w: 'farmer', ipa: '/ˈfɑːmə/', zh: '农民', ex: 'The farmer works on a farm.' },
      { w: 'cook', ipa: '/kʊk/', zh: '厨师', ex: 'The cook makes nice food.' },
      { w: 'police officer', ipa: '/pəˈliːs ˈɒfɪsə/', zh: '警察', ex: 'The police officer helps us.' }
    ]
  },
  talent: {
    name: '才艺',
    words: [
      { w: 'talent', ipa: '/ˈtælənt/', zh: '才能', ex: 'Everyone has a talent.' },
      { w: 'sing', ipa: '/sɪŋ/', zh: '唱歌', ex: 'She can sing very well.' },
      { w: 'dance', ipa: '/dɑːns/', zh: '跳舞', ex: 'They dance on the stage.' },
      { w: 'draw', ipa: '/drɔː/', zh: '画画', ex: 'I like to draw animals.' },
      { w: 'play the piano', ipa: '/pleɪ ðə piˈænəʊ/', zh: '弹钢琴', ex: 'He plays the piano well.' },
      { w: 'magic', ipa: '/ˈmædʒɪk/', zh: '魔术', ex: 'The boy shows us magic.' },
      { w: 'show', ipa: '/ʃəʊ/', zh: '表演', ex: 'We have a talent show.' },
      { w: 'brave', ipa: '/breɪv/', zh: '勇敢的', ex: 'Be brave and try again.' }
    ]
  },
  plants: {
    name: '植物',
    grammar: {
      title: 'There be 句型：某处有某物',
      explain: '表示某处存在某物用 There be 句型：单数用 There is，复数用 There are。',
      examples: ['There is a tree in the garden.', 'There are many flowers.', 'Plants need water and sun.'],
      quiz: {
        q: 'There ____ many flowers in the park.',
        options: ['is', 'are', 'be'],
        answer: 1,
        explain: 'flowers 是复数，所以用 There are。'
      }
    },
    words: [
      { w: 'plant', ipa: '/plɑːnt/', zh: '植物；种植', ex: 'We plant trees in spring.' },
      { w: 'tree', ipa: '/triː/', zh: '树', ex: 'The tree is very tall.' },
      { w: 'flower', ipa: '/ˈflaʊə/', zh: '花', ex: 'This flower is red.' },
      { w: 'grass', ipa: '/ɡrɑːs/', zh: '草', ex: 'The grass is green.' },
      { w: 'leaf', ipa: '/liːf/', zh: '叶子', ex: 'A leaf falls down.' },
      { w: 'seed', ipa: '/siːd/', zh: '种子', ex: 'Put the seed in the soil.' },
      { w: 'grow', ipa: '/ɡrəʊ/', zh: '生长', ex: 'Plants grow in spring.' },
      { w: 'water', ipa: '/ˈwɔːtə/', zh: '水；浇水', ex: 'Plants need water and sun.' }
    ]
  },
  school_events: {
    name: '校园活动',
    words: [
      { w: 'event', ipa: '/ɪˈvent/', zh: '活动', ex: 'The school event is on Friday.' },
      { w: 'sports meet', ipa: '/spɔːts miːt/', zh: '运动会', ex: 'We have a sports meet.' },
      { w: 'art show', ipa: '/ɑːt ʃəʊ/', zh: '美术展', ex: 'Come to our art show.' },
      { w: 'singing contest', ipa: '/ˈsɪŋɪŋ ˈkɒntest/', zh: '歌唱比赛', ex: 'She wins the singing contest.' },
      { w: 'trip', ipa: '/trɪp/', zh: '郊游', ex: 'We go on a school trip.' },
      { w: 'join', ipa: '/dʒɔɪn/', zh: '参加', ex: 'Join us after class.' },
      { w: 'prize', ipa: '/praɪz/', zh: '奖品', ex: 'He gets a prize.' },
      { w: 'cheer', ipa: '/tʃɪə/', zh: '加油', ex: 'We cheer for our team.' }
    ]
  },
  rules: {
    name: '规则与提醒',
    grammar: {
      title: '祈使句：请做 / 请不要做',
      explain: '提醒别人做某事，直接用动词原形开头，加 please 更礼貌；阻止别人做某事用 Don\'t + 动词原形。',
      examples: ['Please be quiet.', "Don't run in the classroom.", 'Follow the rules.'],
      quiz: {
        q: '____ talk in the library.',
        options: ['Not', "Don't", "Doesn't"],
        answer: 1,
        explain: '否定祈使句用 Don\'t + 动词原形，不能用 Not 或 Doesn\'t。'
      }
    },
    words: [
      { w: 'rule', ipa: '/ruːl/', zh: '规则', ex: 'We have many school rules.' },
      { w: 'follow', ipa: '/ˈfɒləʊ/', zh: '遵守', ex: 'Follow the rules, please.' },
      { w: 'quiet', ipa: '/ˈkwaɪət/', zh: '安静的', ex: 'Please be quiet in the library.' },
      { w: 'sign', ipa: '/saɪn/', zh: '标志', ex: 'Look at the sign.' },
      { w: 'wait', ipa: '/weɪt/', zh: '等待', ex: 'Wait for your turn.' },
      { w: 'line', ipa: '/laɪn/', zh: '队；排队', ex: 'Stand in line, please.' },
      { w: 'kind', ipa: '/kaɪnd/', zh: '友善的', ex: 'Be kind to each other.' },
      { w: 'careful', ipa: '/ˈkeəfl/', zh: '小心的', ex: 'Be careful on the road.' }
    ]
  },
  community: {
    name: '社区与场所',
    words: [
      { w: 'community', ipa: '/kəˈmjuːnəti/', zh: '社区', ex: 'I love my community.' },
      { w: 'hospital', ipa: '/ˈhɒspɪtl/', zh: '医院', ex: 'The hospital is near my home.' },
      { w: 'library', ipa: '/ˈlaɪbrəri/', zh: '图书馆', ex: 'We read books in the library.' },
      { w: 'supermarket', ipa: '/ˈsuːpəmɑːkɪt/', zh: '超市', ex: 'Mum buys food in the supermarket.' },
      { w: 'post office', ipa: '/pəʊst ˈɒfɪs/', zh: '邮局', ex: 'The post office is over there.' },
      { w: 'museum', ipa: '/mjuˈziːəm/', zh: '博物馆', ex: 'We visit the museum today.' },
      { w: 'cinema', ipa: '/ˈsɪnəmə/', zh: '电影院', ex: 'Let us go to the cinema.' },
      { w: 'zoo', ipa: '/zuː/', zh: '动物园', ex: 'The zoo is next to the park.' }
    ]
  },
  safety: {
    name: '安全出行',
    words: [
      { w: 'safe', ipa: '/seɪf/', zh: '安全的', ex: 'Safety first!' },
      { w: 'traffic light', ipa: '/ˈtræfɪk laɪt/', zh: '红绿灯', ex: 'Stop at the red traffic light.' },
      { w: 'zebra crossing', ipa: '/ˈzebrə ˈkrɒsɪŋ/', zh: '斑马线', ex: 'Cross at the zebra crossing.' },
      { w: 'helmet', ipa: '/ˈhelmɪt/', zh: '头盔', ex: 'Wear a helmet on your bike.' },
      { w: 'cross', ipa: '/krɒs/', zh: '穿过', ex: 'Do not cross the road alone.' },
      { w: 'careful', ipa: '/ˈkeəfl/', zh: '小心的', ex: 'Be careful when you walk.' },
      { w: 'street', ipa: '/striːt/', zh: '街道', ex: 'Look both ways in the street.' },
      { w: 'danger', ipa: '/ˈdeɪndʒə/', zh: '危险', ex: 'Running here is a danger.' }
    ]
  }
};
