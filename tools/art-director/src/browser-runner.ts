import { captureCommand } from "./commands/capture";
import { doctorCommand } from "./commands/doctor";
import { loginCommand } from "./commands/login";
import { loadConfig } from "./lib/config";

const [command, ...args] = process.argv.slice(2);
let exitCode = 1;
await loadConfig();

if (command === "doctor") exitCode = await doctorCommand();
else if (command === "login") exitCode = await loginCommand(args);
else if (command === "capture") exitCode = await captureCommand(args);
else console.error(`Unsupported browser command: ${command}`);

process.exitCode = exitCode;
