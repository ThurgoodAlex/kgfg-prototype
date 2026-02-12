const Database = require('better-sqlite3');
const path = require('path');

const dbPath = path.join(__dirname, 'kgfg.db');
const db = new Database(dbPath);

// Enable foreign keys
db.pragma('foreign_keys = ON');

// Create tables
db.exec(`
  -- Schools table
  CREATE TABLE IF NOT EXISTS schools (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    reading_goal INTEGER DEFAULT 50000,
    current_minutes INTEGER DEFAULT 0,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP
  );

  -- Classes table
  CREATE TABLE IF NOT EXISTS classes (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    school_id INTEGER NOT NULL,
    name TEXT NOT NULL,
    grade TEXT NOT NULL,
    teacher_name TEXT NOT NULL,
    total_minutes INTEGER DEFAULT 0,
    FOREIGN KEY (school_id) REFERENCES schools(id)
  );

  -- Users (students) table
  CREATE TABLE IF NOT EXISTS users (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    username TEXT UNIQUE NOT NULL,
    name TEXT NOT NULL,
    full_name TEXT NOT NULL,
    avatar TEXT DEFAULT 'default',
    class_id INTEGER NOT NULL,
    role TEXT DEFAULT 'elementary',
    total_minutes INTEGER DEFAULT 0,
    books_read INTEGER DEFAULT 0,
    badges_won INTEGER DEFAULT 0,
    rewards_earned INTEGER DEFAULT 0,
    session_token TEXT,
    session_expires DATETIME,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (class_id) REFERENCES classes(id)
  );

  -- Challenges table
  CREATE TABLE IF NOT EXISTS challenges (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    school_id INTEGER NOT NULL,
    title TEXT NOT NULL,
    description TEXT,
    image TEXT,
    challenge_type TEXT DEFAULT 'minutes',
    goal_value INTEGER NOT NULL,
    start_date DATE NOT NULL,
    end_date DATE NOT NULL,
    is_active INTEGER DEFAULT 1,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (school_id) REFERENCES schools(id)
  );

  -- Challenge badges table
  CREATE TABLE IF NOT EXISTS challenge_badges (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    challenge_id INTEGER NOT NULL,
    name TEXT NOT NULL,
    requirement_value INTEGER NOT NULL,
    has_reward INTEGER DEFAULT 0,
    FOREIGN KEY (challenge_id) REFERENCES challenges(id)
  );

  -- User challenge progress table
  CREATE TABLE IF NOT EXISTS user_challenge_progress (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL,
    challenge_id INTEGER NOT NULL,
    current_value INTEGER DEFAULT 0,
    completed INTEGER DEFAULT 0,
    UNIQUE(user_id, challenge_id),
    FOREIGN KEY (user_id) REFERENCES users(id),
    FOREIGN KEY (challenge_id) REFERENCES challenges(id)
  );

  -- User badges earned table
  CREATE TABLE IF NOT EXISTS user_badges (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL,
    badge_id INTEGER NOT NULL,
    earned_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    reward_claimed INTEGER DEFAULT 0,
    UNIQUE(user_id, badge_id),
    FOREIGN KEY (user_id) REFERENCES users(id),
    FOREIGN KEY (badge_id) REFERENCES challenge_badges(id)
  );

  -- Reading logs table
  CREATE TABLE IF NOT EXISTS reading_logs (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL,
    book_title TEXT NOT NULL,
    book_author TEXT,
    book_cover TEXT,
    minutes_read INTEGER NOT NULL,
    reading_date DATE NOT NULL,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (user_id) REFERENCES users(id)
  );

  -- School milestones table
  CREATE TABLE IF NOT EXISTS milestones (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    school_id INTEGER NOT NULL,
    percentage INTEGER NOT NULL,
    title TEXT NOT NULL,
    achieved INTEGER DEFAULT 0,
    achieved_at DATETIME,
    FOREIGN KEY (school_id) REFERENCES schools(id)
  );

  -- Books table (for teacher-created books)
  CREATE TABLE IF NOT EXISTS books (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    title TEXT NOT NULL,
    author TEXT,
    cover_url TEXT,
    isbn TEXT,
    school_id INTEGER,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (school_id) REFERENCES schools(id)
  );
`);

console.log('Database tables created successfully!');

// Seed initial data
const seedData = () => {
  // Check if data already exists
  const schoolCount = db.prepare('SELECT COUNT(*) as count FROM schools').get();
  if (schoolCount.count > 0) {
    console.log('Database already has data. Skipping seed.');
    return;
  }

  // Insert school
  const insertSchool = db.prepare('INSERT INTO schools (name, reading_goal, current_minutes) VALUES (?, ?, ?)');
  const schoolResult = insertSchool.run('Granite Elementary School', 50000, 15420);
  const schoolId = schoolResult.lastInsertRowid;

  // Insert milestones
  const insertMilestone = db.prepare('INSERT INTO milestones (school_id, percentage, title, achieved, achieved_at) VALUES (?, ?, ?, ?, ?)');
  insertMilestone.run(schoolId, 25, '12,500 minutes read!', 1, '2024-01-15');
  insertMilestone.run(schoolId, 50, '25,000 minutes', 0, null);
  insertMilestone.run(schoolId, 75, '37,500 minutes', 0, null);
  insertMilestone.run(schoolId, 100, '50,000 minutes', 0, null);

  // Insert classes
  const insertClass = db.prepare('INSERT INTO classes (school_id, name, grade, teacher_name, total_minutes) VALUES (?, ?, ?, ?, ?)');
  const class1Result = insertClass.run(schoolId, "Mr. Anderson's 2nd Grade Class", '2nd Grade', 'Mr. Anderson', 3890);
  const class1Id = class1Result.lastInsertRowid;

  const class2Result = insertClass.run(schoolId, "Mrs. Smith's 2nd Grade Class", '2nd Grade', 'Mrs. Smith', 4520);
  const class2Id = class2Result.lastInsertRowid;

  const class3Result = insertClass.run(schoolId, "Ms. Johnson's 2nd Grade Class", '2nd Grade', 'Ms. Johnson', 3450);

  // Insert students
  const insertUser = db.prepare(`
    INSERT INTO users (username, name, full_name, avatar, class_id, total_minutes, books_read, badges_won, rewards_earned)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  // Main user (Alex)
  const alexResult = insertUser.run('alex', 'Alex', 'Alex Johnson', 'default', class1Id, 680, 12, 3, 1);
  const alexId = alexResult.lastInsertRowid;

  // Other students in the class
  insertUser.run('emma', 'Emma S.', 'Emma Smith', 'cat', class1Id, 890, 15, 4, 2);
  insertUser.run('liam', 'Liam T.', 'Liam Thompson', 'dog', class1Id, 752, 10, 3, 1);
  insertUser.run('sophia', 'Sophia R.', 'Sophia Rodriguez', 'owl', class1Id, 645, 8, 2, 1);
  insertUser.run('noah', 'Noah M.', 'Noah Martinez', 'bear', class1Id, 520, 7, 2, 0);
  insertUser.run('olivia', 'Olivia W.', 'Olivia Williams', 'rabbit', class1Id, 403, 5, 1, 0);

  // Insert challenges
  const insertChallenge = db.prepare(`
    INSERT INTO challenges (school_id, title, description, image, challenge_type, goal_value, start_date, end_date, is_active)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  const challenge1Result = insertChallenge.run(
    schoolId,
    'Winter Reading Challenge',
    'Read 300 minutes during the month of January to complete this challenge and earn awesome badges!',
    'winter',
    'minutes',
    300,
    '2024-01-01',
    '2024-01-31',
    1
  );
  const challenge1Id = challenge1Result.lastInsertRowid;

  const challenge2Result = insertChallenge.run(
    schoolId,
    'Adventure Books Challenge',
    'Read 5 adventure books to complete this challenge!',
    'adventure',
    'books',
    5,
    '2024-01-01',
    '2024-03-31',
    1
  );
  const challenge2Id = challenge2Result.lastInsertRowid;

  const challenge3Result = insertChallenge.run(
    schoolId,
    'Spring Reading Challenge',
    'Read 500 minutes during spring!',
    'spring',
    'minutes',
    500,
    '2024-03-01',
    '2024-05-31',
    0
  );

  // Insert challenge badges
  const insertBadge = db.prepare('INSERT INTO challenge_badges (challenge_id, name, requirement_value, has_reward) VALUES (?, ?, ?, ?)');

  // Winter challenge badges
  const badge1 = insertBadge.run(challenge1Id, '100 Minutes', 100, 0);
  const badge2 = insertBadge.run(challenge1Id, '200 Minutes', 200, 0);
  const badge3 = insertBadge.run(challenge1Id, '300 Minutes', 300, 1);

  // Adventure challenge badges
  insertBadge.run(challenge2Id, '1 Book', 1, 0);
  insertBadge.run(challenge2Id, '3 Books', 3, 0);
  insertBadge.run(challenge2Id, '5 Books', 5, 1);

  // Insert user challenge progress
  const insertProgress = db.prepare('INSERT INTO user_challenge_progress (user_id, challenge_id, current_value) VALUES (?, ?, ?)');
  insertProgress.run(alexId, challenge1Id, 200);
  insertProgress.run(alexId, challenge2Id, 2);

  // Insert user badges (earned)
  const insertUserBadge = db.prepare('INSERT INTO user_badges (user_id, badge_id, earned_at) VALUES (?, ?, ?)');
  insertUserBadge.run(alexId, badge1.lastInsertRowid, '2024-01-05');
  insertUserBadge.run(alexId, badge2.lastInsertRowid, '2024-01-15');

  // Insert some reading logs
  const insertLog = db.prepare('INSERT INTO reading_logs (user_id, book_title, book_author, book_cover, minutes_read, reading_date) VALUES (?, ?, ?, ?, ?, ?)');
  insertLog.run(alexId, 'The Magic Tree House', 'Mary Pope Osborne', 'mth', 45, '2024-01-05');
  insertLog.run(alexId, 'Diary of a Wimpy Kid', 'Jeff Kinney', 'doawk', 60, '2024-01-08');
  insertLog.run(alexId, 'Dog Man', 'Dav Pilkey', 'dogman', 35, '2024-01-12');
  insertLog.run(alexId, 'The Magic Tree House', 'Mary Pope Osborne', 'mth', 55, '2024-01-15');

  // Insert sample books
  const insertBook = db.prepare('INSERT INTO books (title, author, cover_url, isbn, school_id) VALUES (?, ?, ?, ?, ?)');
  insertBook.run('The Magic Tree House', 'Mary Pope Osborne', 'mth', '978-0679824114', schoolId);
  insertBook.run('Diary of a Wimpy Kid', 'Jeff Kinney', 'doawk', '978-0810993136', schoolId);
  insertBook.run('Dog Man', 'Dav Pilkey', 'dogman', '978-0545581608', schoolId);
  insertBook.run('Harry Potter and the Sorcerer\'s Stone', 'J.K. Rowling', 'hp', '978-0590353427', schoolId);
  insertBook.run('Percy Jackson: The Lightning Thief', 'Rick Riordan', 'pj', '978-0786838653', schoolId);
  insertBook.run('Charlotte\'s Web', 'E.B. White', 'cw', '978-0064400558', schoolId);
  insertBook.run('The BFG', 'Roald Dahl', 'bfg', '978-0142410387', schoolId);

  console.log('Seed data inserted successfully!');
};

seedData();
db.close();
console.log('Database initialization complete!');
