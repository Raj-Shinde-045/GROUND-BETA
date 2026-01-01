DROP DATABASE IF EXISTS football_analysis;
CREATE DATABASE football_analysis;
USE football_analysis;

CREATE TABLE matches (
    match_id INT AUTO_INCREMENT PRIMARY KEY,
    team_a VARCHAR(255) NOT NULL,
    team_b VARCHAR(255) NOT NULL,
    status ENUM('PENDING', 'LIVE', 'HT', 'FT') DEFAULT 'PENDING',
    start_time TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE players (
    player_id INT AUTO_INCREMENT PRIMARY KEY,
    match_id INT NOT NULL,
    team ENUM('A', 'B') NOT NULL,
    name VARCHAR(255) NOT NULL,
    number INT NOT NULL,
    FOREIGN KEY (match_id) REFERENCES matches(match_id) ON DELETE CASCADE
);

CREATE TABLE events (
    event_id INT AUTO_INCREMENT PRIMARY KEY,
    match_id INT NOT NULL,
    player_id INT,
    team ENUM('A', 'B') NOT NULL,
    action_type VARCHAR(50) NOT NULL,
    zone VARCHAR(50),
    minute INT NOT NULL,
    second INT NOT NULL,
    timestamp TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    linked_event_id INT,
    FOREIGN KEY (match_id) REFERENCES matches(match_id) ON DELETE CASCADE,
    FOREIGN KEY (linked_event_id) REFERENCES events(event_id) ON DELETE SET NULL
);

CREATE TABLE analysis_reports (
    report_id INT AUTO_INCREMENT PRIMARY KEY,
    match_id INT NOT NULL,
    type ENUM('HT', 'FT') NOT NULL,
    content TEXT NOT NULL,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (match_id) REFERENCES matches(match_id) ON DELETE CASCADE
);
