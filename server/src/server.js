require('dotenv').config();

// Import database so the connection is tested on startup
require('./config/database');

const app = require('./app');

const PORT = process.env.PORT || 5000;

app.listen(PORT, () => {
  console.log(`VenueSync server running on port ${PORT} [${process.env.NODE_ENV || 'development'}]`);
});
