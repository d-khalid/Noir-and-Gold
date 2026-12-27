'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { execFileSync } = require('node:child_process');

const root = path.resolve(__dirname, '..');
const stage = path.join(root, '.azure-deploy');
const zipPath = path.join(root, 'azure-deploy.zip');

function run(cmd, args, cwd = root) {
  execFileSync(cmd, args, {
    cwd,
    stdio: 'inherit',
    env: {
      ...process.env,
      DATABASE_URL: process.env.DATABASE_URL || 'postgresql://placeholder:placeholder@localhost:5432/placeholder',
    },
  });
}

console.log('1/4 Installing & building frontend...');
run('npm', ['--prefix', 'noir-and-gold-frontend', 'ci']);
run('npm', ['--prefix', 'noir-and-gold-frontend', 'run', 'build']);

console.log('2/4 Installing & building backend...');
run('npm', ['--prefix', 'noir-and-gold-backend', 'ci']);
run('npm', ['--prefix', 'noir-and-gold-backend', 'run', 'build']);

console.log('3/4 Staging lean Azure App Service bundle...');
fs.rmSync(stage, { recursive: true, force: true });
fs.mkdirSync(path.join(stage, 'noir-and-gold-frontend'), { recursive: true });
fs.mkdirSync(path.join(stage, 'noir-and-gold-backend', 'database'), { recursive: true });

fs.copyFileSync(path.join(root, 'package.json'), path.join(stage, 'package.json'));
fs.cpSync(
  path.join(root, 'noir-and-gold-frontend', 'dist'),
  path.join(stage, 'noir-and-gold-frontend', 'dist'),
  { recursive: true },
);
fs.cpSync(
  path.join(root, 'noir-and-gold-backend', 'dist'),
  path.join(stage, 'noir-and-gold-backend', 'dist'),
  { recursive: true },
);
fs.cpSync(
  path.join(root, 'noir-and-gold-backend', 'database', 'migrations'),
  path.join(stage, 'noir-and-gold-backend', 'database', 'migrations'),
  { recursive: true },
);
fs.cpSync(
  path.join(root, 'noir-and-gold-backend', 'prisma'),
  path.join(stage, 'noir-and-gold-backend', 'prisma'),
  { recursive: true },
);
fs.copyFileSync(
  path.join(root, 'noir-and-gold-backend', 'package.json'),
  path.join(stage, 'noir-and-gold-backend', 'package.json'),
);
fs.copyFileSync(
  path.join(root, 'noir-and-gold-backend', 'package-lock.json'),
  path.join(stage, 'noir-and-gold-backend', 'package-lock.json'),
);
fs.copyFileSync(
  path.join(root, 'noir-and-gold-backend', 'prisma.config.ts'),
  path.join(stage, 'noir-and-gold-backend', 'prisma.config.ts'),
);

console.log('4/4 Installing production-only backend dependencies & Prisma Client...');
run('npm', ['ci', '--omit=dev'], path.join(stage, 'noir-and-gold-backend'));

if (process.argv.includes('--zip')) {
  fs.rmSync(zipPath, { force: true });
  run('zip', ['-qr', zipPath, '.'], stage);
  console.log('Created:', zipPath);
} else {
  console.log('Staged bundle at:', stage);
}
