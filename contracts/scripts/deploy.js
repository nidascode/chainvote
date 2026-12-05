// Deploys VotingSystem, grants the backend relayer admin rights, seeds demo
// elections on a local chain, and writes the address + ABI where the backend
// and frontend read them.
const fs = require("node:fs");
const path = require("node:path");
const { ethers, network, artifacts } = require("hardhat");

const OUTPUTS = [
  path.join(__dirname, "..", "..", "backend", "src", "contract", "VotingSystem.json"),
  path.join(__dirname, "..", "..", "frontend", "src", "contract", "VotingSystem.json"),
];

async function main() {
  const isLocal = network.name === "localhost" || network.name === "hardhat";
  const [deployer, second] = await ethers.getSigners();
  
  console.log(`Network:  ${network.name}`);
  console.log(`Deployer: ${deployer.address}`);

  const voting = await ethers.deployContract("VotingSystem");
  await voting.waitForDeployment();
  const address = await voting.getAddress();
  const deployBlock = (await voting.deploymentTransaction().wait()).blockNumber;
  console.log(`VotingSystem deployed at ${address} (block ${deployBlock})`);

  // The backend approves voter registrations with its own key ("relayer").
  // Locally that is Hardhat account #1; elsewhere pass RELAYER_ADDRESS.
  const relayer = process.env.RELAYER_ADDRESS || (isLocal && second ? second.address : null);
  if (relayer) {
    await (await voting.setAdmin(relayer, true)).wait();
    console.log(`Relayer granted admin: ${relayer}`);
  } else {
    console.log("No RELAYER_ADDRESS set: the backend will not be able to approve registrations.");
  }

  if (isLocal) {
    const now = (await ethers.provider.getBlock("latest")).timestamp;
    const DAY = 24 * 3600;
    await (
      await voting.createElection(
        "Student Council President",
        "Choose the president of the student council for the coming year.",
        now,
        now + 7 * DAY,
        ["Ayesha Khan", "Bilal Ahmed", "Sara Malik"]
      )
    ).wait();
    await (
      await voting.createElection(
        "Annual Budget Priority",
        "Which area should receive the largest share of next year's budget?",
        now + 2 * DAY,
        now + 9 * DAY,
        ["Library and labs", "Sports facilities", "Scholarships", "Campus transport"]
      )
    ).wait();
    console.log("Seeded 2 demo elections (1 open now, 1 upcoming).");
  }

  const { chainId } = await ethers.provider.getNetwork();
  const { abi } = await artifacts.readArtifact("VotingSystem");
  const payload = JSON.stringify(
    { address, chainId: Number(chainId), network: network.name, deployBlock, abi },
    null,
    2
  );
  for (const file of OUTPUTS) {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, payload + "\n");
    console.log(`Wrote ${path.relative(path.join(__dirname, "..", ".."), file)}`);
  }
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
