const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const swaggerUi = require('swagger-ui-express');
const env = require('./config/env');
const swaggerSpec = require('./config/swagger');
const sanitizeRequest = require('./middlewares/sanitize.middleware');
const { notFoundHandler, errorHandler } = require('./middlewares/error.middleware');
const adminPanelRoutes = require('./routes');

const app = express();

app.use(helmet());
app.use(cors({ origin: env.corsOrigins.includes('*') ? true : env.corsOrigins, credentials: true }));
app.use(express.json({ limit: '15mb' }));
app.use(express.urlencoded({ extended: true, limit: '15mb' }));
app.use(sanitizeRequest);

app.get('/api-docs.json', (req, res) => res.json(swaggerSpec));
app.use('/api-docs', swaggerUi.serve, swaggerUi.setup(swaggerSpec));

app.use('/api/v1/admin', adminPanelRoutes);

app.use(notFoundHandler);
app.use(errorHandler);

module.exports = app;
