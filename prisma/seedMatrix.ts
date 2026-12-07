import { prisma } from '../src/lib/prisma';
import bcrypt from 'bcrypt';

async function main() {
  console.log("Emptying OrgUnits and connecting...");
  await prisma.user.deleteMany({ where: { email: { endsWith: "@test.com" } } });
  await prisma.orgUnit.deleteMany({});
  
  const boardUnit = await prisma.orgUnit.create({
    data: { name: "Company Board", level: 1 }
  });

  const hashedAdminPass = await bcrypt.hash("password123", 10);
  const hashedPass = await bcrypt.hash("password", 10);

  const admin = await prisma.user.findFirst({ where: { role: "Admin" } });
  if (admin) {
    await prisma.user.update({ where: { id: admin.id }, data: { orgUnitId: boardUnit.id, password: hashedAdminPass } });
  } else {
    await prisma.user.create({
      data: { name: "System Admin", email: "admin@board.com", password: hashedAdminPass, role: "Admin", orgUnitId: boardUnit.id }
    });
  }

  // Create Groups
  const groupA = await prisma.orgUnit.create({ data: { name: "Group A", level: 3, parentId: boardUnit.id } });
  const groupB = await prisma.orgUnit.create({ data: { name: "Group B", level: 3, parentId: boardUnit.id } });
  const groupC = await prisma.orgUnit.create({ data: { name: "Group C", level: 3, parentId: boardUnit.id } });

  console.log("Created Units.");

  // Group A: 1 Leader, 3 Members
  const leaderA = await prisma.user.create({ data: { name: "Alice (Leader A)", email: "leaderA@test.com", password: hashedPass, role: "Manager", orgUnitId: groupA.id } });
  await prisma.orgUnit.update({ where: { id: groupA.id }, data: { managerId: leaderA.id }});
  await prisma.user.create({ data: { name: "Arthur", email: "arthur@test.com", password: hashedPass, role: "Employee", orgUnitId: groupA.id } });
  await prisma.user.create({ data: { name: "Amy", email: "amy@test.com", password: hashedPass, role: "Employee", orgUnitId: groupA.id } });
  await prisma.user.create({ data: { name: "Andy", email: "andy@test.com", password: hashedPass, role: "Employee", orgUnitId: groupA.id } });

  // Group B: 1 Leader, 2 Member
  const leaderB = await prisma.user.create({ data: { name: "Bob (Leader B)", email: "leaderB@test.com", password: hashedPass, role: "Manager", orgUnitId: groupB.id } });
  await prisma.orgUnit.update({ where: { id: groupB.id }, data: { managerId: leaderB.id }});
  await prisma.user.create({ data: { name: "Ben", email: "ben@test.com", password: hashedPass, role: "Employee", orgUnitId: groupB.id } });
  await prisma.user.create({ data: { name: "Beth", email: "beth@test.com", password: hashedPass, role: "Employee", orgUnitId: groupB.id } });

  // Group C: 1 Leader, 4 Members
  const leaderC = await prisma.user.create({ data: { name: "Charlie (Leader C)", email: "leaderC@test.com", password: hashedPass, role: "Manager", orgUnitId: groupC.id } });
  await prisma.orgUnit.update({ where: { id: groupC.id }, data: { managerId: leaderC.id }});
  await prisma.user.create({ data: { name: "Chloe", email: "chloe@test.com", password: hashedPass, role: "Employee", orgUnitId: groupC.id } });
  await prisma.user.create({ data: { name: "Cameron", email: "cameron@test.com", password: hashedPass, role: "Employee", orgUnitId: groupC.id } });
  await prisma.user.create({ data: { name: "Claire", email: "claire@test.com", password: hashedPass, role: "Employee", orgUnitId: groupC.id } });
  await prisma.user.create({ data: { name: "Cody", email: "cody@test.com", password: hashedPass, role: "Employee", orgUnitId: groupC.id } });

  console.log("Seed completed.");
}

main().catch(e => {
  console.error(e);
  process.exit(1);
}).finally(async () => {
  await prisma.$disconnect();
});
