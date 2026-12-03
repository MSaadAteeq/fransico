import bcrypt from 'bcryptjs'

const pin = process.argv[2] ?? ''
if (!/^\d{4}$/.test(pin)) {
  console.error('Use a 4-digit PIN: npm run pin -- 1234')
  process.exit(1)
}

const hash = await bcrypt.hash(pin, 10)
console.log(hash)
