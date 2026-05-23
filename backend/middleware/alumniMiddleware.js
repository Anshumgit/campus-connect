// middleware/alumniMiddleware.js
module.exports = function alumniMiddleware(req, res, next) {
  const user = req.session?.user;
  if (!user) return res.status(401).json({ message: 'Not logged in' });
  if (user.role !== 'alumni') return res.status(403).json({ message: 'Alumni only' });
  next();
};