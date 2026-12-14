const passport = require('passport');
const { Strategy: JwtStrategy, ExtractJwt } = require('passport-jwt');
const { Strategy: GoogleStrategy } = require('passport-google-oauth20');
const pool = require('./database');

// ─── JWT ─────────────────────────────────────────────────────────────────────
passport.use(
  new JwtStrategy(
    {
      jwtFromRequest: ExtractJwt.fromAuthHeaderAsBearerToken(),
      secretOrKey: process.env.JWT_SECRET,
    },
    async (payload, done) => {
      try {
        const { rows } = await pool.query(
          'SELECT id, email, name, role, is_active FROM users WHERE id = $1',
          [payload.sub]
        );
        if (!rows[0] || !rows[0].is_active) return done(null, false);
        return done(null, rows[0]);
      } catch (err) {
        return done(err, false);
      }
    }
  )
);

// ─── GOOGLE OAUTH ─────────────────────────────────────────────────────────────
if (process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET) {
  passport.use(
    new GoogleStrategy(
      {
        clientID: process.env.GOOGLE_CLIENT_ID,
        clientSecret: process.env.GOOGLE_CLIENT_SECRET,
        callbackURL: process.env.GOOGLE_CALLBACK_URL || '/api/auth/google/callback',
      },
      async (accessToken, refreshToken, profile, done) => {
        try {
          const email = profile.emails?.[0]?.value;
          if (!email) return done(new Error('No email from Google'), false);

          // Upsert: find by oauth_id or email
          const { rows } = await pool.query(
            `INSERT INTO users (email, name, oauth_provider, oauth_id, role)
             VALUES ($1, $2, 'google', $3, 'organiser')
             ON CONFLICT (email) DO UPDATE
               SET oauth_provider = 'google',
                   oauth_id       = EXCLUDED.oauth_id,
                   name           = COALESCE(users.name, EXCLUDED.name)
             RETURNING id, email, name, role, is_active`,
            [email, profile.displayName, profile.id]
          );
          const user = rows[0];
          if (!user.is_active) return done(null, false, { message: 'Account disabled' });
          return done(null, user);
        } catch (err) {
          return done(err, false);
        }
      }
    )
  );
}

module.exports = passport;
