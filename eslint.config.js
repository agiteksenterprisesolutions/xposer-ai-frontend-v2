import js from '@eslint/js'
import globals from 'globals'
import react from 'eslint-plugin-react'
import reactHooks from 'eslint-plugin-react-hooks'
import reactRefresh from 'eslint-plugin-react-refresh'

// XPAI-49 / XPAI-241: access is decided by permissions, never by a role's
// name, because organizations rename and invent roles. These selectors catch
// a role name compared with a literal (`role === 'admin'`, `user.role !==
// 'manager'`) or looked up in a list (`['manager', 'officer'].includes(role)`).
// A deliberate exception gets an eslint-disable comment saying why.
const ROLE = '/^(role|role_code|roleCode)$/'
const roleRuleMessage =
  'Branch on a permission (useCan / userCan with PERM or ACCESS), not on a role name: organizations rename and add roles.'
const roleNameChecks = [
  // role === 'x', 'x' === role, user.role === 'x', 'x' === user.role
  `BinaryExpression[operator=/^[!=]==?$/][left.name=${ROLE}][right.type='Literal']`,
  `BinaryExpression[operator=/^[!=]==?$/][right.name=${ROLE}][left.type='Literal']`,
  `BinaryExpression[operator=/^[!=]==?$/][left.property.name=${ROLE}][right.type='Literal']`,
  `BinaryExpression[operator=/^[!=]==?$/][right.property.name=${ROLE}][left.type='Literal']`,
  // user?.role === 'x' (optional chaining wraps the member in a ChainExpression)
  `BinaryExpression[operator=/^[!=]==?$/][left.expression.property.name=${ROLE}][right.type='Literal']`,
  `BinaryExpression[operator=/^[!=]==?$/][right.expression.property.name=${ROLE}][left.type='Literal']`,
  // ['a', 'b'].includes(role) / .includes(user.role)
  `CallExpression[callee.property.name='includes'][callee.object.type='ArrayExpression'][arguments.0.name=${ROLE}]`,
  `CallExpression[callee.property.name='includes'][callee.object.type='ArrayExpression'][arguments.0.property.name=${ROLE}]`,
].map((selector) => ({ selector, message: roleRuleMessage }))

export default [
  { ignores: ['dist', 'public', 'node_modules'] },
  {
    files: ['**/*.{js,jsx}'],
    ...js.configs.recommended,
    plugins: {
      react,
      'react-hooks': reactHooks,
      'react-refresh': reactRefresh,
    },
    languageOptions: {
      ecmaVersion: 'latest',
      sourceType: 'module',
      globals: globals.browser,
      parserOptions: { ecmaFeatures: { jsx: true } },
    },
    rules: {
      ...js.configs.recommended.rules,
      ...reactHooks.configs.recommended.rules,
      // Marks components used only as JSX (<Icon />, <motion.div>) as used.
      'react/jsx-uses-vars': 'error',
      'react-refresh/only-export-components': ['warn', { allowConstantExport: true }],
      // Unused catch parameters are allowed (ESLint 8's default); a leading
      // underscore marks an argument that is unused on purpose.
      'no-unused-vars': [
        'error',
        { varsIgnorePattern: '^[A-Z_]', argsIgnorePattern: '^_', caughtErrors: 'none', ignoreRestSiblings: true },
      ],
      'no-restricted-syntax': ['error', ...roleNameChecks],
    },
  },
  // Node scripts (checks, tooling) and config files run outside the browser.
  {
    files: ['scripts/**/*.{js,mjs}', '*.config.js', 'vite.config.js'],
    languageOptions: { globals: globals.node },
  },
  // Server-side LiveKit token code (CommonJS) that sits in src/ but is not
  // imported by the app.
  {
    files: ['src/api/tokenGen.js'],
    languageOptions: { sourceType: 'commonjs', globals: globals.node },
  },
]
