import winston from 'winston';

const logger = winston.createLogger({
    level: process.env.DEBUG === '1' ? 'debug' : 'info',
    
    format: winston.format.combine(
      winston.format.timestamp(),
      winston.format.simple()
    ),
    
    transports: [
      new winston.transports.Console({
        format: winston.format.combine(
          winston.format.colorize(),
          winston.format.simple()
        )
      })
    ]
});

export default logger;
