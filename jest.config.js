module.exports = {
  testEnvironment: 'jsdom',            // for React tests
  setupFiles: ['<rootDir>/jest.setup.js'],
  setupFilesAfterEnv: ['@testing-library/jest-dom/extend-expect'],
  moduleNameMapper: {
    '\\.(css|less|png|jpg|svg)$': 'identity-obj-proxy',
    '^(.*/)?utils/env$': '<rootDir>/src/utils/env.jest.js',
  },
  transform: {
    '^.+\\.(js|jsx)$': 'babel-jest'
  },
  transformIgnorePatterns: [
    '/node_modules/(?!@mui|react-material-ui-carousel)/'
  ],
  testPathIgnorePatterns: ['/node_modules/', '/build/', '/dist/', '/e2e/', '/backend/'],
};
