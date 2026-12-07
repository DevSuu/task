import { prisma } from '../src/lib/prisma';

function getRandomInt(min: number, max: number) {
  return Math.floor(Math.random() * (max - min + 1)) + min;
}

const FIRST_NAMES = ["James", "Mary", "John", "Patricia", "Robert", "Jennifer", "Michael", "Linda", "William", "Elizabeth", "David", "Barbara", "Richard", "Susan", "Joseph", "Jessica", "Thomas", "Sarah", "Charles", "Karen", "Oliver", "Emma", "Jack", "Charlotte", "Harry", "Amelia", "Jacob", "Mia", "Charlie", "Harper", "Thomas", "Evelyn", "George", "Abigail", "Oscar", "Emily", "James", "Elizabeth", "William", "Mila", "Jake", "Ella", "Connor", "Avery", "Callum", "Sofia", "Lachlan", "Camila", "Mason", "Aria", "Ben", "Scarlett", "Liam", "Victoria", "Noah", "Madison", "Ethan", "Luna", "Lucas", "Grace", "Ben", "Chloe", "William", "Penelope", "Jack", "Layla", "Liam", "Riley", "Noah", "Zoey", "Oliver", "Nora", "Elijah", "Lily", "Lucas", "Eleanor", "Mason", "Hannah"];
const LAST_NAMES = ["Smith", "Johnson", "Williams", "Brown", "Jones", "Garcia", "Miller", "Davis", "Rodriguez", "Martinez", "Hernandez", "Lopez", "Gonzalez", "Wilson", "Anderson", "Thomas", "Taylor", "Moore", "Jackson", "Martin", "Lee", "Perez", "Thompson", "White", "Harris", "Sanchez", "Clark", "Ramirez", "Lewis", "Robinson", "Walker", "Young", "Allen", "King", "Wright", "Scott", "Torres", "Nguyen", "Hill", "Flores", "Green", "Adams", "Nelson", "Baker", "Hall", "Rivera", "Campbell", "Mitchell", "Carter", "Roberts", "Gomez", "Phillips", "Evans", "Turner", "Diaz", "Parker", "Cruz", "Edwards", "Collins", "Reyes", "Stewart", "Morris", "Morales", "Murphy", "Cook", "Rogers", "Gutierrez", "Ortiz", "Morgan", "Cooper", "Peterson", "Bailey", "Reed", "Kelly", "Howard", "Ramos", "Kim", "Cox", "Ward"];

function getRandomName() {
  return `${FIRST_NAMES[getRandomInt(0, FIRST_NAMES.length-1)]} ${LAST_NAMES[getRandomInt(0, LAST_NAMES.length-1)]}`;
}

async function main() {
  console.log("Cleaning database...");
  await prisma.activity.deleteMany({});
  await prisma.notification.deleteMany({});
  await prisma.comment.deleteMany({});
  await prisma.subtask.deleteMany({});
  await prisma.attachment.deleteMany({});
  await prisma.tag.deleteMany({});
  await prisma.task.deleteMany({});
  await prisma.user.deleteMany({});
  await prisma.orgUnit.deleteMany({});

  console.log("Creating Hierarchy (Level 1)...");
  
  const hq = await prisma.orgUnit.create({
    data: { name: "Global Enterprise HQ", level: 1 }
  });

  console.log("Creating Hierarchy (Level 2)...");
  const divisions = [];
  const divNames = ["Financial Division", "IT Division", "Technical Division"];
  for (const dName of divNames) {
    const div = await prisma.orgUnit.create({
      data: { name: dName, level: 2, parentId: hq.id }
    });
    divisions.push(div);
  }

  console.log("Creating Hierarchy (Level 3)...");
  const teams = [];
  
  // Financial Division (index 0) units
  const finUnits = ["Accounting", "Auditing", "Payroll", "Investment"];
  for(const name of finUnits) {
    teams.push(await prisma.orgUnit.create({ data: { name, level: 3, parentId: divisions[0].id } }));
  }

  // IT Division (index 1) units
  const itUnits = ["Infrastructure", "Software Engineering", "Cybersecurity", "Data Analytics", "Helpdesk"];
  for(const name of itUnits) {
    teams.push(await prisma.orgUnit.create({ data: { name, level: 3, parentId: divisions[1].id } }));
  }

  // Technical Division (index 2) units
  const techUnits = ["Hardware", "Maintenance", "QA", "R&D"];
  for(const name of techUnits) {
    teams.push(await prisma.orgUnit.create({ data: { name, level: 3, parentId: divisions[2].id } }));
  }

  console.log("Seeding Users...");

  const allUsers = [];

  // Create real admin for logging in easily
  const adminUser = await prisma.user.create({
    data: {
      name: "Global Admin",
      email: "admin@test.com",
      password: "$2b$10$cLfUlVIL9rRqonP04J9tzOW3OhNWHH1LuFlNrDk.Mg6Lo/b7FNxaS",
      role: "Admin",
      orgUnitId: hq.id,
    }
  });

  // Level 1: 5 Board members
  for (let i = 0; i < 5; i++) {
    const u = await prisma.user.create({
      data: {
        name: getRandomName(),
        email: `l1_board_${i}@test.com`,
        password: "$2b$10$cLfUlVIL9rRqonP04J9tzOW3OhNWHH1LuFlNrDk.Mg6Lo/b7FNxaS",
        role: "Manager",
        orgUnitId: hq.id,
        velocityPoints: getRandomInt(100, 1000)
      }
    });
    allUsers.push(u);
  }

  // Assign HQ manager
  await prisma.orgUnit.update({ where: { id: hq.id }, data: { managerId: allUsers[0].id }});

  // Level 2: 12 Division leaders/execs across 3 divisions
  const l2Managers = [];
  for (let i = 0; i < 12; i++) {
    const div = divisions[i % 3];
    const u = await prisma.user.create({
      data: {
        name: getRandomName(),
        email: `l2_exec_${i}@test.com`,
        password: "$2b$10$cLfUlVIL9rRqonP04J9tzOW3OhNWHH1LuFlNrDk.Mg6Lo/b7FNxaS",
        role: "Manager",
        orgUnitId: div.id,
        velocityPoints: getRandomInt(50, 600)
      }
    });
    allUsers.push(u);
    if (!l2Managers[i % 3]) {
      l2Managers[i % 3] = u;
      await prisma.orgUnit.update({ where: { id: div.id }, data: { managerId: u.id }});
    }
  }

  // Level 3: 5 to 15 members per team
  const l3Managers = [];
  let userCounter = 0;
  for (let t = 0; t < teams.length; t++) {
    const team = teams[t];
    const memberCount = getRandomInt(5, 15);
    for (let m = 0; m < memberCount; m++) {
      const u = await prisma.user.create({
        data: {
          name: getRandomName(),
          email: `l3_mem_${userCounter}@test.com`,
          password: "$2b$10$cLfUlVIL9rRqonP04J9tzOW3OhNWHH1LuFlNrDk.Mg6Lo/b7FNxaS",
          role: "Employee",
          orgUnitId: team.id,
          velocityPoints: getRandomInt(0, 300)
        }
      });
      allUsers.push(u);
      userCounter++;
      
      if (m === 0) {
        l3Managers[t] = u;
        await prisma.orgUnit.update({ where: { id: team.id }, data: { managerId: u.id }});
      }
    }
  }

  console.log(`Created ${allUsers.length} total members across ${teams.length} teams.`);

  console.log("Creating 10 randomized tasks...");

  const taskTitles = [
    "Finalize Q3 Budget Projections",
    "Release Version 4.2.0 to Staging",
    "Onboard new B2B Lead Generator",
    "Deprecate Legacy Auth Tokens",
    "Redesign Landing Page Hero Section",
    "Negotiate Enterprise Logistics Contract",
    "Resolve Memory Leak in Node Cluster",
    "Conduct User Testing for Mobile App",
    "Compile Annual Board Presentation",
    "Audit Infrastructure for Security Compliance"
  ];
  const statuses = ["Pending", "In Progress", "Review", "Done"];
  const priorities = ["Low", "Medium", "High"];

  for (let i = 0; i < 10; i++) {
    const creator = allUsers[getRandomInt(0, allUsers.length - 1)];
    const status = statuses[getRandomInt(0, statuses.length - 1)];
    
    // Random dates
    const isLate = Math.random() > 0.5;
    const dueDate = new Date();
    dueDate.setDate(dueDate.getDate() + (isLate ? -getRandomInt(1, 10) : getRandomInt(1, 20)));

    const task = await prisma.task.create({
      data: {
        title: taskTitles[i],
        description: `<p>Randomly simulated task assignment.</p>`,
        status: status,
        priority: priorities[getRandomInt(0, priorities.length - 1)],
        dueDate: dueDate,
        originalDueDate: dueDate,
        estimatedHours: getRandomInt(5, 40),
        loggedHours: status !== "Pending" ? getRandomInt(1, 40) : 0,
        creatorId: creator.id,
        extensionStrikes: isLate && status === "Done" ? 1 : 0
      }
    });

    // Assign randomly to 1 group OR 1-3 individuals
    if (Math.random() > 0.5) {
      // Assign to group
      const allOrgs = [hq, ...divisions, ...teams];
      const targetGroup = allOrgs[getRandomInt(0, allOrgs.length - 1)];
      await prisma.task.update({
        where: { id: task.id },
        data: { assigneeGroups: { connect: { id: targetGroup.id } } }
      });
    } else {
      // Assign to individuals
      const assignees = [];
      const numC = getRandomInt(1, 3);
      for(let x=0; x<numC; x++) {
        assignees.push({ id: allUsers[getRandomInt(0, allUsers.length - 1)].id });
      }
      await prisma.task.update({
        where: { id: task.id },
        data: { assignees: { connect: assignees } }
      });
    }
  }

  console.log("Database seeded successfully.");
  console.log("===============================");
  console.log("Global Admin Login: admin@test.com / password123");
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
