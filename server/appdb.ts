import path from 'node:path'
import { DATA_DIR, openDatabase } from './db'

export const DB_FILE = path.join(DATA_DIR, 'clothing.db')

/** 应用运行时使用的业务库（测试不要导入本文件，改用 openDatabase(':memory:')） */
export const db = openDatabase(DB_FILE)
