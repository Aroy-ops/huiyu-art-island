'use strict';

const { registerAuthRoutes } = require('./auth');
const { registerContentRoutes } = require('./content');
const { registerCheckinRoutes } = require('./checkins');
const { registerReviewRoutes } = require('./review');
const { registerAdminRoutes } = require('./admin');
const { registerTagRoutes } = require('./tags');
const { registerEventRoutes } = require('./events');
const { registerWishRoutes } = require('./wishes');
const { registerJobRoutes } = require('./jobs');
const { registerTeachingRoutes } = require('./teaching');
const { registerLeaderboardRoutes } = require('./leaderboard');
const { registerBestowalRoutes } = require('./bestowals');
const { registerCharacterRoutes } = require('./characters');
const { registerExecutionRoutes } = require('./executions');
const { registerNpcRoutes } = require('./npcs');
const { registerWorshipRoutes } = require('./worship');
const { registerAppearanceRoutes } = require('./appearance');
const { registerOcRoutes } = require('./ocs');
const { registerMomentRoutes } = require('./moments');
const { registerLobbyRoutes } = require('./lobby');
const { registerAnnouncementRoutes } = require('./announcements');
const { registerSocialRoutes } = require('./social');
const { registerInteractionRoutes } = require('./interactions');
const { registerReviewerReviewRoutes } = require('./reviewer');
const { registerAppealRoutes } = require('./appeals');

function registerRoutes() {
  registerAuthRoutes();
  registerContentRoutes();
  registerCheckinRoutes();
  registerTagRoutes();
  registerEventRoutes();
  registerWishRoutes();
  registerJobRoutes();
  registerTeachingRoutes();
  registerLeaderboardRoutes();
  registerBestowalRoutes();
  registerCharacterRoutes();
  registerExecutionRoutes();
  registerNpcRoutes();
  registerWorshipRoutes();
  registerAppearanceRoutes();
  registerOcRoutes();
  registerMomentRoutes();
  registerLobbyRoutes();
  registerAnnouncementRoutes();
  registerSocialRoutes();
  registerInteractionRoutes();
  registerReviewRoutes();
  registerReviewerReviewRoutes();
  registerAppealRoutes();
  registerAdminRoutes();
}

module.exports = { registerRoutes };
