// KGFG Prototype - Dynamic JavaScript with API

const API_BASE = '/api';

// State
let currentUser = null;
let authToken = null;
let classInfo = null;
let timerRunning = false;
let timerSeconds = 0;
let timerInterval = null;
let selectedBook = null;
let currentLeaderboardType = 'class';
let searchResults = [];

// ==================== UTILITIES ====================

function escapeAttr(str) {
    return String(str).replace(/&/g, '&amp;').replace(/'/g, '&#39;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

// ==================== API HELPERS ====================

async function apiCall(endpoint, options = {}) {
    const headers = {
        'Content-Type': 'application/json',
        ...(authToken && { 'Authorization': `Bearer ${authToken}` })
    };

    try {
        const response = await fetch(`${API_BASE}${endpoint}`, {
            ...options,
            headers: { ...headers, ...options.headers }
        });

        const data = await response.json();

        if (!response.ok) {
            throw new Error(data.error || 'Something went wrong');
        }

        return data;
    } catch (error) {
        console.error('API Error:', error);
        throw error;
    }
}

// ==================== INITIALIZATION ====================

document.addEventListener('DOMContentLoaded', async () => {
    // Check for existing session
    const savedToken = localStorage.getItem('kgfg_token');

    if (savedToken) {
        authToken = savedToken;
        try {
            const data = await apiCall('/auth/session');
            currentUser = data.user;
            await initializeHomepage();
            showPage('homepage');
        } catch (error) {
            // Session expired
            localStorage.removeItem('kgfg_token');
            showPage('login-page');
        }
    } else {
        showPage('login-page');
    }

    hideLoading();

    // Set default date
    const today = new Date().toISOString().split('T')[0];
    const dateInput = document.getElementById('reading-date');
    if (dateInput) dateInput.value = today;
});

function hideLoading() {
    document.getElementById('loading-screen').classList.add('hidden');
}

function showLoading() {
    document.getElementById('loading-screen').classList.remove('hidden');
}

// ==================== PAGE NAVIGATION ====================

function showPage(pageId) {
    document.querySelectorAll('.page').forEach(page => {
        page.classList.remove('active');
    });
    document.getElementById(pageId).classList.add('active');
}

function goHome() {
    showPage('homepage');
    resetLogReading();
}

// ==================== AUTHENTICATION ====================

async function login() {
    const errorDiv = document.getElementById('login-error');
    errorDiv.style.display = 'none';

    try {
        showLoading();
        // For prototype, login as 'alex' - in production would use SSO
        const data = await apiCall('/auth/login', {
            method: 'POST',
            body: JSON.stringify({ username: 'alex' })
        });

        authToken = data.token;
        currentUser = data.user;
        localStorage.setItem('kgfg_token', authToken);

        await initializeHomepage();
        showPage('homepage');
    } catch (error) {
        errorDiv.textContent = error.message || 'Oops! We couldn\'t log you in. Please try again.';
        errorDiv.style.display = 'block';
    } finally {
        hideLoading();
    }
}

async function logout() {
    try {
        await apiCall('/auth/logout', { method: 'POST' });
    } catch (error) {
        // Ignore logout errors
    }

    authToken = null;
    currentUser = null;
    localStorage.removeItem('kgfg_token');
    showPage('login-page');
}

// ==================== HOMEPAGE ====================

async function initializeHomepage() {
    updateHeaderUI();
    await Promise.all([
        loadClassInfo(),
        loadSchoolProgress(),
        loadChallenges(),
        loadLeaderboard('class')
    ]);
}

function updateHeaderUI() {
    if (!currentUser) return;

    document.getElementById('header-name').textContent = currentUser.name;
    document.getElementById('header-avatar').src = getAvatarUrl(currentUser.avatar, 40);
}

function getAvatarUrl(avatar, size = 100) {
    const colors = {
        'default': '9E9E9E/FFFFFF',
        'cat': 'FF6B6B/FFFFFF',
        'dog': '4ECDC4/FFFFFF',
        'owl': '6C63FF/FFFFFF',
        'rabbit': 'FFE66D/333333',
        'bear': 'A0522D/FFFFFF',
        'fox': 'FF8C00/FFFFFF'
    };
    const color = colors[avatar] || colors['default'];
    const text = avatar === 'default' ? 'ME' : avatar.charAt(0).toUpperCase() + avatar.slice(1);
    return `https://via.placeholder.com/${size}x${size}/${color}?text=${text}`;
}

async function loadClassInfo() {
    try {
        classInfo = await apiCall(`/users/${currentUser.id}/class`);
        document.getElementById('class-name').textContent = classInfo.name;
    } catch (error) {
        document.getElementById('class-name').textContent = 'Uh oh! Couldn\'t load class info';
    }
}

async function loadSchoolProgress() {
    try {
        const progress = await apiCall('/progress');

        document.getElementById('minutes-read').textContent = progress.currentMinutes.toLocaleString();
        document.getElementById('goal-minutes').textContent = progress.readingGoal.toLocaleString();
        document.getElementById('percent-complete').textContent = progress.percentage;
        document.getElementById('progress-fill').style.width = `${Math.min(progress.percentage, 100)}%`;

        // Store milestones for modal
        window.schoolMilestones = progress.milestones;
    } catch (error) {
        console.error('Failed to load progress:', error);
    }
}

async function loadChallenges() {
    const grid = document.getElementById('challenges-grid');

    try {
        const challenges = await apiCall(`/users/${currentUser.id}/challenges`);

        if (challenges.length === 0) {
            grid.innerHTML = '<div class="empty-state"><p>No challenges right now. Check back soon!</p></div>';
            return;
        }

        grid.innerHTML = challenges.map(challenge => {
            const progress = challenge.current_value || 0;
            const percentage = Math.min((progress / challenge.goal_value) * 100, 100);
            const isActive = challenge.is_active === 1;
            const imageUrl = getChallengeImageUrl(challenge.image);

            return `
                <div class="challenge-card ${isActive ? 'active' : 'inactive'}"
                     onclick="${isActive ? `showChallenge(${challenge.id})` : ''}">
                    <img src="${imageUrl}" alt="${challenge.title}">
                    <h4>${challenge.title}</h4>
                    <p>${isActive ? challenge.description.substring(0, 40) + '...' : 'Coming soon!'}</p>
                    ${isActive ? `
                        <div class="challenge-progress">
                            <div class="challenge-bar">
                                <div class="challenge-fill" style="width: ${percentage}%"></div>
                            </div>
                            <span>${progress}/${challenge.goal_value} ${challenge.challenge_type === 'minutes' ? 'min' : 'books'}</span>
                        </div>
                    ` : ''}
                </div>
            `;
        }).join('');
    } catch (error) {
        grid.innerHTML = '<div class="error-message">Oops! We couldn\'t load challenges. Please refresh the page.</div>';
    }
}

function getChallengeImageUrl(image) {
    const images = {
        'winter': 'https://via.placeholder.com/200x100/87CEEB/FFFFFF?text=Winter+Reading',
        'adventure': 'https://via.placeholder.com/200x100/228B22/FFFFFF?text=Adventure+Books',
        'spring': 'https://via.placeholder.com/200x100/98FB98/333333?text=Spring+Reading'
    };
    return images[image] || `https://via.placeholder.com/200x100/6C63FF/FFFFFF?text=${image || 'Challenge'}`;
}

// ==================== LEADERBOARD ====================

async function loadLeaderboard(type) {
    const list = document.getElementById('leaderboard');
    currentLeaderboardType = type;

    try {
        let endpoint = '/leaderboards?';

        if (type === 'class') {
            endpoint += `type=class&classId=${classInfo?.id || 1}`;
        } else if (type === 'grade') {
            endpoint += `type=grade&grade=${classInfo?.grade || '2nd Grade'}`;
        } else {
            endpoint += `type=school&schoolId=${classInfo?.school_id || 1}`;
        }

        const leaderboard = await apiCall(endpoint);

        if (leaderboard.length === 0) {
            list.innerHTML = '<div class="empty-state"><p>No data yet!</p></div>';
            return;
        }

        list.innerHTML = leaderboard.map(item => {
            const isMe = type === 'class' && item.id === currentUser?.id;
            const isFirst = item.rank === 1;
            const displayName = isMe ? `${item.name} (You!)` : item.name;

            return `
                <div class="leaderboard-item ${isFirst ? 'highlight' : ''} ${isMe ? 'me' : ''}">
                    <span class="rank">${item.rank}</span>
                    <span class="name">${displayName}</span>
                    <span class="minutes">${item.minutes.toLocaleString()} min</span>
                </div>
            `;
        }).join('');
    } catch (error) {
        list.innerHTML = '<div class="error-message">Oops! We couldn\'t load the leaderboard.</div>';
    }
}

function switchLeaderboard(type) {
    document.querySelectorAll('.leaderboard-tabs .tab').forEach(tab => {
        tab.classList.remove('active');
    });
    document.querySelector(`.leaderboard-tabs .tab[data-type="${type}"]`).classList.add('active');
    loadLeaderboard(type);
}

function refreshLeaderboard() {
    loadLeaderboard(currentLeaderboardType);
}

// ==================== PROFILE ====================

async function showProfile() {
    showPage('profile-page');

    try {
        const profile = await apiCall(`/users/${currentUser.id}`);

        document.getElementById('profile-avatar').src = getAvatarUrl(profile.avatar, 100);
        document.getElementById('profile-name').textContent = profile.fullName;
        document.getElementById('profile-grade').textContent = `${profile.grade} - ${profile.className}`;
        document.getElementById('profile-school').textContent = profile.schoolName;

        document.getElementById('stat-minutes').textContent = profile.totalMinutes.toLocaleString();
        document.getElementById('stat-books').textContent = profile.booksRead;
        document.getElementById('stat-badges').textContent = profile.badgesWon;
        document.getElementById('stat-rewards').textContent = profile.rewardsEarned;

        // Update current user data
        currentUser = { ...currentUser, ...profile };

        // Render badges
        const badgesGrid = document.getElementById('badges-grid');
        if (profile.badges && profile.badges.length > 0) {
            badgesGrid.innerHTML = profile.badges.map(badge => `
                <div class="badge-item ${badge.has_reward ? 'has-reward' : ''}">
                    <div class="badge-icon">${badge.requirement_value}</div>
                    <span>${badge.name}</span>
                    <small>${new Date(badge.earned_at).toLocaleDateString()}</small>
                </div>
            `).join('');
        } else {
            badgesGrid.innerHTML = '<div class="empty-state"><p>No badges yet. Keep reading!</p></div>';
        }
    } catch (error) {
        console.error('Failed to load profile:', error);
    }
}

function changeAvatar() {
    document.getElementById('avatar-modal').classList.add('active');
}

function closeAvatarModal() {
    document.getElementById('avatar-modal').classList.remove('active');
}

async function selectAvatar(avatarType) {
    try {
        await apiCall(`/users/${currentUser.id}/avatar`, {
            method: 'PATCH',
            body: JSON.stringify({ avatar: avatarType })
        });

        currentUser.avatar = avatarType;
        document.getElementById('profile-avatar').src = getAvatarUrl(avatarType, 100);
        document.getElementById('header-avatar').src = getAvatarUrl(avatarType, 40);
        closeAvatarModal();
    } catch (error) {
        alert('Oops! We couldn\'t update your avatar. Please try again.');
    }
}

// ==================== MILESTONES ====================

function showMilestones() {
    const timeline = document.getElementById('milestones-timeline');
    const milestones = window.schoolMilestones || [];

    timeline.innerHTML = milestones.map(milestone => `
        <div class="milestone ${milestone.achieved ? 'achieved' : ''}"
             onclick="${milestone.achieved ? `showMilestoneDetail(${milestone.percentage}, '${milestone.achieved_at}')` : ''}">
            <div class="milestone-icon">${milestone.percentage}%</div>
            <div class="milestone-info">
                <h4>${milestone.title}</h4>
                <p>${milestone.achieved
                    ? `Achieved on ${new Date(milestone.achieved_at).toLocaleDateString()}`
                    : 'Keep reading to reach this milestone!'}</p>
            </div>
        </div>
    `).join('');

    document.getElementById('milestones-modal').classList.add('active');
}

function closeMilestones() {
    document.getElementById('milestones-modal').classList.remove('active');
}

function showMilestoneDetail(percentage, achievedAt) {
    alert(`Milestone ${percentage}% Details:\n\nThis milestone was reached on ${new Date(achievedAt).toLocaleDateString()}!\n\nGreat job, everyone!`);
}

// ==================== CHALLENGES ====================

async function showChallenge(challengeId) {
    showPage('challenge-page');

    try {
        const challenge = await apiCall(`/challenges/${challengeId}?userId=${currentUser.id}`);

        document.getElementById('challenge-title').textContent = challenge.title;
        document.getElementById('challenge-image').src = getChallengeImageUrl(challenge.image).replace('200x100', '600x150');
        document.getElementById('challenge-dates').textContent =
            `${new Date(challenge.start_date).toLocaleDateString()} - ${new Date(challenge.end_date).toLocaleDateString()}`;
        document.getElementById('challenge-description').textContent = challenge.description;

        const percentage = Math.min((challenge.userProgress / challenge.goal_value) * 100, 100);
        document.getElementById('challenge-progress-fill').style.width = `${percentage}%`;
        document.getElementById('challenge-progress-text').textContent =
            `${challenge.userProgress} / ${challenge.goal_value} ${challenge.challenge_type === 'minutes' ? 'minutes' : 'books'}`;

        // Render badges
        const badgesList = document.getElementById('challenge-badges-list');
        badgesList.innerHTML = challenge.badges.map(badge => {
            const badgeEarned = badge.earned;
            const hasReward = badge.has_reward === 1;

            return `
                <div class="challenge-badge ${badgeEarned ? 'earned' : ''} ${hasReward ? 'has-reward' : ''}">
                    <div class="badge-circle">${badge.requirement_value}</div>
                    <span>${badge.name}</span>
                    <small>${challenge.userProgress}/${badge.requirement_value}</small>
                </div>
            `;
        }).join('');
    } catch (error) {
        alert('Oops! We couldn\'t load this challenge. Please try again.');
        goHome();
    }
}

// ==================== LOG READING ====================

function showLogReading() {
    showPage('log-reading-page');
    document.getElementById('book-search-section').style.display = 'block';
    document.getElementById('book-selected-section').style.display = 'none';

    const today = new Date().toISOString().split('T')[0];
    document.getElementById('reading-date').value = today;

    // Load initial books
    searchBooks();
}

async function searchBooks() {
    const searchTerm = document.getElementById('book-search').value;
    const resultsDiv = document.getElementById('book-results');

    try {
        const books = await apiCall(`/books/search?q=${encodeURIComponent(searchTerm)}`);

        if (books.length === 0) {
            resultsDiv.innerHTML = '<div class="empty-state"><p>No books found. Try a different search!</p></div>';
            return;
        }

        searchResults = books;
        resultsDiv.innerHTML = books.map((book, index) => `
            <div class="book-result" onclick="selectBookByIndex(${index})">
                <img src="https://via.placeholder.com/50x70/6C63FF/FFFFFF?text=${encodeURIComponent(book.title.substring(0, 3))}" alt="${escapeAttr(book.title)}">
                <div>
                    <h4>${escapeAttr(book.title)}</h4>
                    <p>${escapeAttr(book.author || 'Unknown Author')}</p>
                </div>
            </div>
        `).join('');
    } catch (error) {
        resultsDiv.innerHTML = '<div class="error-message">Oops! We couldn\'t search for books. Please try again.</div>';
    }
}

function selectBookByIndex(index) {
    selectBook(searchResults[index]);
}

function selectBook(book) {
    selectedBook = book;

    document.getElementById('book-search-section').style.display = 'none';
    document.getElementById('book-selected-section').style.display = 'block';

    document.getElementById('selected-book-cover').src =
        `https://via.placeholder.com/80x110/6C63FF/FFFFFF?text=${encodeURIComponent(book.title.substring(0, 5))}`;
    document.getElementById('selected-book-title').textContent = book.title;
    document.getElementById('selected-book-author').textContent = book.author || 'Unknown Author';
}

// Timer functions
function toggleTimer() {
    const btn = document.getElementById('timer-btn');

    if (!timerRunning) {
        timerRunning = true;
        btn.textContent = 'Stop Timer';
        btn.style.background = '#FF6B6B';
        btn.style.color = 'white';

        timerInterval = setInterval(() => {
            timerSeconds++;
            updateTimerDisplay();
        }, 1000);
    } else {
        timerRunning = false;
        btn.textContent = 'Start Timer';
        btn.style.background = '';
        btn.style.color = '';

        clearInterval(timerInterval);

        const minutes = Math.ceil(timerSeconds / 60);
        document.getElementById('minutes-input').value = minutes;
    }
}

function resetTimer() {
    timerRunning = false;
    timerSeconds = 0;
    clearInterval(timerInterval);

    const btn = document.getElementById('timer-btn');
    btn.textContent = 'Start Timer';
    btn.style.background = '';
    btn.style.color = '';

    updateTimerDisplay();
}

function updateTimerDisplay() {
    const hours = Math.floor(timerSeconds / 3600);
    const minutes = Math.floor((timerSeconds % 3600) / 60);
    const seconds = timerSeconds % 60;

    document.getElementById('timer-display').textContent =
        `${hours.toString().padStart(2, '0')}:${minutes.toString().padStart(2, '0')}:${seconds.toString().padStart(2, '0')}`;
}

function resetLogReading() {
    document.getElementById('book-search').value = '';
    document.getElementById('book-results').innerHTML = '';
    document.getElementById('minutes-input').value = '';
    document.getElementById('log-error').style.display = 'none';
    selectedBook = null;
    resetTimer();
}

async function submitReading() {
    const errorDiv = document.getElementById('log-error');
    errorDiv.style.display = 'none';

    const minutes = parseInt(document.getElementById('minutes-input').value);
    const readingDate = document.getElementById('reading-date').value;

    if (!selectedBook) {
        errorDiv.textContent = 'Please select a book first!';
        errorDiv.style.display = 'block';
        return;
    }

    if (!minutes || minutes <= 0) {
        errorDiv.textContent = 'Please enter how many minutes you read.';
        errorDiv.style.display = 'block';
        return;
    }

    if (minutes > 480) {
        errorDiv.textContent = 'Wow! That\'s a lot! Please enter less than 480 minutes (8 hours).';
        errorDiv.style.display = 'block';
        return;
    }

    try {
        const result = await apiCall('/reading-logs', {
            method: 'POST',
            body: JSON.stringify({
                userId: currentUser.id,
                bookTitle: selectedBook.title,
                bookAuthor: selectedBook.author,
                bookCover: selectedBook.cover_url,
                minutesRead: minutes,
                readingDate: readingDate
            })
        });

        // Update local user data
        if (result.user) {
            currentUser.totalMinutes = result.user.totalMinutes;
            currentUser.badgesWon = result.user.badgesWon;
            currentUser.rewardsEarned = result.user.rewardsEarned;
        }

        // Show celebration if earned badges with rewards
        if (result.newBadges && result.newBadges.length > 0) {
            const hasReward = result.newBadges.some(b => b.hasReward);
            showCelebration(result.newBadges, hasReward);
        } else {
            alert(result.message || `Great job! You logged ${minutes} minutes of reading!`);
            goHome();
            // Refresh data
            loadSchoolProgress();
            loadChallenges();
            loadLeaderboard(currentLeaderboardType);
        }
    } catch (error) {
        errorDiv.textContent = error.message || 'Oops! We couldn\'t save your reading. Please try again.';
        errorDiv.style.display = 'block';
    }
}

function showCelebration(badges, hasReward) {
    const message = badges.map(b => b.name).join(', ');
    document.getElementById('celebration-message').textContent = `You earned: ${message}!`;

    if (hasReward) {
        document.getElementById('reward-message').style.display = 'block';
    } else {
        document.getElementById('reward-message').style.display = 'none';
    }

    document.getElementById('celebration-modal').classList.add('active');
}

function closeCelebration() {
    document.getElementById('celebration-modal').classList.remove('active');
    goHome();
    // Refresh data
    loadSchoolProgress();
    loadChallenges();
    loadLeaderboard(currentLeaderboardType);
}

// ==================== EVENT LISTENERS ====================

// Close modals when clicking outside
document.addEventListener('click', (e) => {
    if (e.target.classList.contains('modal')) {
        e.target.classList.remove('active');
    }
});

// Keyboard support for search
document.addEventListener('keypress', (e) => {
    if (e.key === 'Enter' && e.target.id === 'book-search') {
        searchBooks();
    }
});
