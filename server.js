const express = require('express');
const cors = require('cors');
const path = require('path');
const Database = require('better-sqlite3');

const app = express();
const PORT = 3000;

// Database connection
const dbPath = path.join(__dirname, 'database', 'kgfg.db');
const db = new Database(dbPath);
db.pragma('foreign_keys = ON');

// Middleware
app.use(cors());
app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));

// ==================== AUTH ROUTES ====================

// Login (simplified for prototype - would use SSO in production)
app.post('/api/auth/login', (req, res) => {
  const { username } = req.body;

  try {
    const user = db.prepare(`
      SELECT u.*, c.name as class_name, c.grade, c.teacher_name, s.name as school_name
      FROM users u
      JOIN classes c ON u.class_id = c.id
      JOIN schools s ON c.school_id = s.id
      WHERE u.username = ?
    `).get(username || 'alex');

    if (!user) {
      return res.status(401).json({ error: 'User not found' });
    }

    // Generate simple session token
    const token = Buffer.from(`${user.id}-${Date.now()}`).toString('base64');
    const expires = new Date(Date.now() + 24 * 60 * 60 * 1000); // 24 hours

    db.prepare('UPDATE users SET session_token = ?, session_expires = ? WHERE id = ?')
      .run(token, expires.toISOString(), user.id);

    res.json({
      token,
      user: {
        id: user.id,
        name: user.name,
        fullName: user.full_name,
        avatar: user.avatar,
        className: user.class_name,
        grade: user.grade,
        teacherName: user.teacher_name,
        schoolName: user.school_name,
        role: user.role,
        totalMinutes: user.total_minutes,
        booksRead: user.books_read,
        badgesWon: user.badges_won,
        rewardsEarned: user.rewards_earned
      }
    });
  } catch (error) {
    console.error('Login error:', error);
    res.status(500).json({ error: 'Oops! Something went wrong. Please try again.' });
  }
});

// Validate session
app.get('/api/auth/session', (req, res) => {
  const token = req.headers.authorization?.replace('Bearer ', '');

  if (!token) {
    return res.status(401).json({ error: 'No session' });
  }

  try {
    const user = db.prepare(`
      SELECT u.*, c.name as class_name, c.grade, c.teacher_name, s.name as school_name
      FROM users u
      JOIN classes c ON u.class_id = c.id
      JOIN schools s ON c.school_id = s.id
      WHERE u.session_token = ? AND u.session_expires > datetime('now')
    `).get(token);

    if (!user) {
      return res.status(401).json({ error: 'Session expired' });
    }

    res.json({
      user: {
        id: user.id,
        name: user.name,
        fullName: user.full_name,
        avatar: user.avatar,
        className: user.class_name,
        grade: user.grade,
        teacherName: user.teacher_name,
        schoolName: user.school_name,
        role: user.role,
        totalMinutes: user.total_minutes,
        booksRead: user.books_read,
        badgesWon: user.badges_won,
        rewardsEarned: user.rewards_earned
      }
    });
  } catch (error) {
    console.error('Session error:', error);
    res.status(500).json({ error: 'Oops! Something went wrong.' });
  }
});

// Logout
app.post('/api/auth/logout', (req, res) => {
  const token = req.headers.authorization?.replace('Bearer ', '');

  if (token) {
    db.prepare('UPDATE users SET session_token = NULL, session_expires = NULL WHERE session_token = ?')
      .run(token);
  }

  res.json({ success: true });
});

// ==================== USER ROUTES ====================

// Get user profile
app.get('/api/users/:id', (req, res) => {
  try {
    const user = db.prepare(`
      SELECT u.*, c.name as class_name, c.grade, c.teacher_name, s.name as school_name
      FROM users u
      JOIN classes c ON u.class_id = c.id
      JOIN schools s ON c.school_id = s.id
      WHERE u.id = ?
    `).get(req.params.id);

    if (!user) {
      return res.status(404).json({ error: 'User not found' });
    }

    // Get user's badges
    const badges = db.prepare(`
      SELECT ub.*, cb.name, cb.requirement_value, cb.has_reward, c.title as challenge_title
      FROM user_badges ub
      JOIN challenge_badges cb ON ub.badge_id = cb.id
      JOIN challenges c ON cb.challenge_id = c.id
      WHERE ub.user_id = ?
      ORDER BY ub.earned_at DESC
    `).all(req.params.id);

    res.json({
      id: user.id,
      name: user.name,
      fullName: user.full_name,
      avatar: user.avatar,
      className: user.class_name,
      grade: user.grade,
      teacherName: user.teacher_name,
      schoolName: user.school_name,
      totalMinutes: user.total_minutes,
      booksRead: user.books_read,
      badgesWon: user.badges_won,
      rewardsEarned: user.rewards_earned,
      badges
    });
  } catch (error) {
    console.error('Get user error:', error);
    res.status(500).json({ error: 'Oops! We couldn\'t load your profile.' });
  }
});

// Update user avatar
app.patch('/api/users/:id/avatar', (req, res) => {
  const { avatar } = req.body;

  try {
    db.prepare('UPDATE users SET avatar = ? WHERE id = ?').run(avatar, req.params.id);
    res.json({ success: true, avatar });
  } catch (error) {
    console.error('Update avatar error:', error);
    res.status(500).json({ error: 'Oops! We couldn\'t update your avatar.' });
  }
});

// ==================== SCHOOL/PROGRESS ROUTES ====================

// Get school progress
app.get('/api/schools/:id/progress', (req, res) => {
  try {
    const school = db.prepare('SELECT * FROM schools WHERE id = ?').get(req.params.id);

    if (!school) {
      return res.status(404).json({ error: 'School not found' });
    }

    const milestones = db.prepare(`
      SELECT * FROM milestones WHERE school_id = ? ORDER BY percentage ASC
    `).all(req.params.id);

    const percentage = Math.round((school.current_minutes / school.reading_goal) * 100);

    res.json({
      schoolName: school.name,
      currentMinutes: school.current_minutes,
      readingGoal: school.reading_goal,
      percentage,
      milestones
    });
  } catch (error) {
    console.error('Get progress error:', error);
    res.status(500).json({ error: 'Uh oh! We couldn\'t fetch the school\'s progress.' });
  }
});

// Get school progress by user's school
app.get('/api/progress', (req, res) => {
  try {
    // Get school from user's class
    const school = db.prepare(`
      SELECT s.* FROM schools s
      JOIN classes c ON c.school_id = s.id
      LIMIT 1
    `).get();

    if (!school) {
      return res.status(404).json({ error: 'School not found' });
    }

    const milestones = db.prepare(`
      SELECT * FROM milestones WHERE school_id = ? ORDER BY percentage ASC
    `).all(school.id);

    const percentage = Math.round((school.current_minutes / school.reading_goal) * 100);

    res.json({
      schoolName: school.name,
      currentMinutes: school.current_minutes,
      readingGoal: school.reading_goal,
      percentage,
      milestones
    });
  } catch (error) {
    console.error('Get progress error:', error);
    res.status(500).json({ error: 'Uh oh! We couldn\'t fetch the school\'s progress.' });
  }
});

// ==================== CHALLENGE ROUTES ====================

// Get all challenges
app.get('/api/challenges', (req, res) => {
  try {
    const challenges = db.prepare(`
      SELECT * FROM challenges ORDER BY is_active DESC, start_date DESC
    `).all();

    res.json(challenges);
  } catch (error) {
    console.error('Get challenges error:', error);
    res.status(500).json({ error: 'Oops! We couldn\'t load the challenges.' });
  }
});

// Get challenge details with user progress
app.get('/api/challenges/:id', (req, res) => {
  const userId = req.query.userId;

  try {
    const challenge = db.prepare('SELECT * FROM challenges WHERE id = ?').get(req.params.id);

    if (!challenge) {
      return res.status(404).json({ error: 'Challenge not found' });
    }

    const badges = db.prepare(`
      SELECT * FROM challenge_badges WHERE challenge_id = ? ORDER BY requirement_value ASC
    `).all(req.params.id);

    let userProgress = null;
    let earnedBadges = [];

    if (userId) {
      userProgress = db.prepare(`
        SELECT * FROM user_challenge_progress WHERE user_id = ? AND challenge_id = ?
      `).get(userId, req.params.id);

      earnedBadges = db.prepare(`
        SELECT cb.id FROM user_badges ub
        JOIN challenge_badges cb ON ub.badge_id = cb.id
        WHERE ub.user_id = ? AND cb.challenge_id = ?
      `).all(userId, req.params.id).map(b => b.id);
    }

    res.json({
      ...challenge,
      badges: badges.map(badge => ({
        ...badge,
        earned: earnedBadges.includes(badge.id)
      })),
      userProgress: userProgress?.current_value || 0
    });
  } catch (error) {
    console.error('Get challenge error:', error);
    res.status(500).json({ error: 'Oops! We couldn\'t load this challenge.' });
  }
});

// Get user's challenge progress
app.get('/api/users/:userId/challenges', (req, res) => {
  try {
    const progress = db.prepare(`
      SELECT c.*, ucp.current_value, ucp.completed
      FROM challenges c
      LEFT JOIN user_challenge_progress ucp ON c.id = ucp.challenge_id AND ucp.user_id = ?
      WHERE c.is_active = 1
      ORDER BY c.start_date DESC
    `).all(req.params.userId);

    res.json(progress);
  } catch (error) {
    console.error('Get user challenges error:', error);
    res.status(500).json({ error: 'Oops! We couldn\'t load your challenges.' });
  }
});

// ==================== LEADERBOARD ROUTES ====================

// Get class leaderboard
app.get('/api/leaderboards/class/:classId', (req, res) => {
  try {
    const students = db.prepare(`
      SELECT id, name, total_minutes FROM users
      WHERE class_id = ?
      ORDER BY total_minutes DESC
      LIMIT 10
    `).all(req.params.classId);

    res.json(students.map((s, i) => ({
      rank: i + 1,
      id: s.id,
      name: s.name,
      minutes: s.total_minutes
    })));
  } catch (error) {
    console.error('Get class leaderboard error:', error);
    res.status(500).json({ error: 'Oops! We couldn\'t load the leaderboard.' });
  }
});

// Get grade leaderboard (classes in same grade)
app.get('/api/leaderboards/grade/:grade', (req, res) => {
  try {
    const classes = db.prepare(`
      SELECT id, name, total_minutes FROM classes
      WHERE grade = ?
      ORDER BY total_minutes DESC
      LIMIT 10
    `).all(req.params.grade);

    res.json(classes.map((c, i) => ({
      rank: i + 1,
      id: c.id,
      name: c.name,
      minutes: c.total_minutes
    })));
  } catch (error) {
    console.error('Get grade leaderboard error:', error);
    res.status(500).json({ error: 'Oops! We couldn\'t load the leaderboard.' });
  }
});

// Get school leaderboard (all grades)
app.get('/api/leaderboards/school/:schoolId', (req, res) => {
  try {
    const grades = db.prepare(`
      SELECT grade, SUM(total_minutes) as total_minutes
      FROM classes
      WHERE school_id = ?
      GROUP BY grade
      ORDER BY total_minutes DESC
    `).all(req.params.schoolId);

    res.json(grades.map((g, i) => ({
      rank: i + 1,
      name: g.grade,
      minutes: g.total_minutes
    })));
  } catch (error) {
    console.error('Get school leaderboard error:', error);
    res.status(500).json({ error: 'Oops! We couldn\'t load the leaderboard.' });
  }
});

// Generic leaderboard endpoint
app.get('/api/leaderboards', (req, res) => {
  const { type, classId, grade, schoolId } = req.query;

  try {
    let results = [];

    if (type === 'class' && classId) {
      results = db.prepare(`
        SELECT id, name, total_minutes FROM users
        WHERE class_id = ?
        ORDER BY total_minutes DESC
        LIMIT 10
      `).all(classId);
    } else if (type === 'grade' && grade) {
      results = db.prepare(`
        SELECT id, name, total_minutes FROM classes
        WHERE grade = ?
        ORDER BY total_minutes DESC
        LIMIT 10
      `).all(grade);
    } else if (type === 'school') {
      results = db.prepare(`
        SELECT grade as name, SUM(total_minutes) as total_minutes
        FROM classes
        GROUP BY grade
        ORDER BY total_minutes DESC
      `).all();
    }

    res.json(results.map((r, i) => ({
      rank: i + 1,
      id: r.id,
      name: r.name,
      minutes: r.total_minutes
    })));
  } catch (error) {
    console.error('Get leaderboard error:', error);
    res.status(500).json({ error: 'Oops! We couldn\'t load the leaderboard.' });
  }
});

// ==================== BOOK ROUTES ====================

// Search books
app.get('/api/books/search', (req, res) => {
  const { q } = req.query;

  try {
    let books;
    if (q) {
      books = db.prepare(`
        SELECT * FROM books
        WHERE title LIKE ? OR author LIKE ? OR isbn LIKE ?
        LIMIT 10
      `).all(`%${q}%`, `%${q}%`, `%${q}%`);
    } else {
      books = db.prepare('SELECT * FROM books LIMIT 5').all();
    }

    res.json(books);
  } catch (error) {
    console.error('Search books error:', error);
    res.status(500).json({ error: 'Oops! We couldn\'t search for books.' });
  }
});

// ==================== READING LOG ROUTES ====================

// Log reading
app.post('/api/reading-logs', (req, res) => {
  const { userId, bookTitle, bookAuthor, bookCover, minutesRead, readingDate } = req.body;

  if (!userId || !bookTitle || !minutesRead) {
    return res.status(400).json({ error: 'Please fill in all required fields.' });
  }

  if (minutesRead <= 0 || minutesRead > 480) {
    return res.status(400).json({ error: 'Please enter between 1 and 480 minutes.' });
  }

  try {
    // Start transaction
    const insertLog = db.prepare(`
      INSERT INTO reading_logs (user_id, book_title, book_author, book_cover, minutes_read, reading_date)
      VALUES (?, ?, ?, ?, ?, ?)
    `);

    const updateUser = db.prepare(`
      UPDATE users SET total_minutes = total_minutes + ? WHERE id = ?
    `);

    const updateClass = db.prepare(`
      UPDATE classes SET total_minutes = total_minutes + ?
      WHERE id = (SELECT class_id FROM users WHERE id = ?)
    `);

    const updateSchool = db.prepare(`
      UPDATE schools SET current_minutes = current_minutes + ?
      WHERE id = (SELECT s.id FROM schools s JOIN classes c ON c.school_id = s.id JOIN users u ON u.class_id = c.id WHERE u.id = ?)
    `);

    // Execute transaction
    const transaction = db.transaction(() => {
      insertLog.run(userId, bookTitle, bookAuthor || '', bookCover || '', minutesRead, readingDate || new Date().toISOString().split('T')[0]);
      updateUser.run(minutesRead, userId);
      updateClass.run(minutesRead, userId);
      updateSchool.run(minutesRead, userId);

      // Update challenge progress for active minute-based challenges
      const activeChallenges = db.prepare(`
        SELECT c.id FROM challenges c
        WHERE c.is_active = 1 AND c.challenge_type = 'minutes'
        AND date('now') BETWEEN c.start_date AND c.end_date
      `).all();

      for (const challenge of activeChallenges) {
        // Upsert challenge progress
        db.prepare(`
          INSERT INTO user_challenge_progress (user_id, challenge_id, current_value)
          VALUES (?, ?, ?)
          ON CONFLICT(user_id, challenge_id) DO UPDATE SET current_value = current_value + ?
        `).run(userId, challenge.id, minutesRead, minutesRead);
      }
    });

    transaction();

    // Check for new badges earned
    const newBadges = [];
    const userProgress = db.prepare(`
      SELECT ucp.*, c.title as challenge_title
      FROM user_challenge_progress ucp
      JOIN challenges c ON ucp.challenge_id = c.id
      WHERE ucp.user_id = ?
    `).all(userId);

    for (const progress of userProgress) {
      const badges = db.prepare(`
        SELECT cb.* FROM challenge_badges cb
        LEFT JOIN user_badges ub ON cb.id = ub.badge_id AND ub.user_id = ?
        WHERE cb.challenge_id = ? AND cb.requirement_value <= ? AND ub.id IS NULL
      `).all(userId, progress.challenge_id, progress.current_value);

      for (const badge of badges) {
        db.prepare('INSERT INTO user_badges (user_id, badge_id) VALUES (?, ?)').run(userId, badge.id);
        db.prepare('UPDATE users SET badges_won = badges_won + 1 WHERE id = ?').run(userId);

        if (badge.has_reward) {
          db.prepare('UPDATE users SET rewards_earned = rewards_earned + 1 WHERE id = ?').run(userId);
        }

        newBadges.push({
          name: badge.name,
          hasReward: badge.has_reward === 1,
          challengeTitle: progress.challenge_title
        });
      }
    }

    // Check for milestone achievements
    const school = db.prepare(`
      SELECT s.* FROM schools s
      JOIN classes c ON c.school_id = s.id
      JOIN users u ON u.class_id = c.id
      WHERE u.id = ?
    `).get(userId);

    const percentage = Math.round((school.current_minutes / school.reading_goal) * 100);

    const newMilestone = db.prepare(`
      UPDATE milestones
      SET achieved = 1, achieved_at = datetime('now')
      WHERE school_id = ? AND percentage <= ? AND achieved = 0
    `).run(school.id, percentage);

    // Get updated user
    const updatedUser = db.prepare('SELECT * FROM users WHERE id = ?').get(userId);

    res.json({
      success: true,
      message: `Great job! You logged ${minutesRead} minutes of reading!`,
      newBadges,
      milestoneReached: newMilestone.changes > 0,
      user: {
        totalMinutes: updatedUser.total_minutes,
        booksRead: updatedUser.books_read,
        badgesWon: updatedUser.badges_won,
        rewardsEarned: updatedUser.rewards_earned
      }
    });
  } catch (error) {
    console.error('Log reading error:', error);
    res.status(500).json({ error: 'Oops! We couldn\'t save your reading. Please try again.' });
  }
});

// Get user's reading history
app.get('/api/users/:userId/reading-logs', (req, res) => {
  try {
    const logs = db.prepare(`
      SELECT * FROM reading_logs
      WHERE user_id = ?
      ORDER BY reading_date DESC, created_at DESC
      LIMIT 50
    `).all(req.params.userId);

    res.json(logs);
  } catch (error) {
    console.error('Get reading logs error:', error);
    res.status(500).json({ error: 'Oops! We couldn\'t load your reading history.' });
  }
});

// ==================== UTILITY ROUTES ====================

// Get user's class info
app.get('/api/users/:userId/class', (req, res) => {
  try {
    const classInfo = db.prepare(`
      SELECT c.*, s.id as school_id, s.name as school_name
      FROM classes c
      JOIN users u ON u.class_id = c.id
      JOIN schools s ON c.school_id = s.id
      WHERE u.id = ?
    `).get(req.params.userId);

    if (!classInfo) {
      return res.status(404).json({ error: 'Class not found' });
    }

    res.json(classInfo);
  } catch (error) {
    console.error('Get class error:', error);
    res.status(500).json({ error: 'Oops! We couldn\'t load your class info.' });
  }
});

// Serve the frontend
app.get('*', (req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'index.html'));
});

// Start server
app.listen(PORT, () => {
  console.log(`KGFG server running at http://localhost:${PORT}`);
  console.log('Press Ctrl+C to stop');
});

// Graceful shutdown
process.on('SIGINT', () => {
  db.close();
  process.exit();
});
