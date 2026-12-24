/** What the GitHub Actions studio opens with: check, build, then deploy, with a matrix, files handed on and two environments. */
export const WORKFLOW_STARTER = `# Paste your own workflow here, or import the files from .github/workflows.
name: Shop CI

on:
  push:
    branches: [main]
  pull_request:
  schedule:
    - cron: "0 6 * * 1"

permissions:
  contents: read

jobs:
  lint:
    runs-on: ubuntu-latest
    timeout-minutes: 10
    steps:
      - uses: actions/checkout@v5
      - uses: actions/setup-node@v5
        with:
          node-version: 22
          cache: npm
      - run: npm ci
      - run: npm run lint

  test:
    runs-on: ubuntu-latest
    timeout-minutes: 20
    strategy:
      matrix:
        node: [20, 22, 24]
    steps:
      - uses: actions/checkout@v5
      - uses: actions/setup-node@v5
        with:
          node-version: \${{ matrix.node }}
          cache: npm
      - run: npm ci
      - run: npm test

  build:
    needs: [lint, test]
    runs-on: ubuntu-latest
    timeout-minutes: 15
    steps:
      - uses: actions/checkout@v5
      - uses: actions/setup-node@v5
        with:
          node-version: 22
          cache: npm
      - run: npm ci
      - run: npm run build
      - uses: actions/upload-artifact@v4
        with:
          name: site
          path: dist

  staging:
    name: Deploy to staging
    needs: build
    if: github.ref == 'refs/heads/main'
    runs-on: ubuntu-latest
    timeout-minutes: 10
    environment:
      name: staging
      url: https://staging.shop.example.com
    steps:
      - uses: actions/download-artifact@v5
        with:
          name: site
      - name: Upload the site
        run: ./deploy.sh staging
        env:
          DEPLOY_TOKEN: \${{ secrets.STAGING_TOKEN }}

  production:
    name: Deploy to production
    needs: staging
    runs-on: ubuntu-latest
    timeout-minutes: 10
    environment:
      name: production
      url: https://shop.example.com
    steps:
      - uses: actions/download-artifact@v5
        with:
          name: site
      - name: Upload the site
        run: ./deploy.sh production
        env:
          DEPLOY_TOKEN: \${{ secrets.PRODUCTION_TOKEN }}
`;
