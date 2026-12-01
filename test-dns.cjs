const dns = require("node:dns");

dns.setServers(["8.8.8.8", "8.8.4.4"]);

dns.promises
  .resolveSrv("_mongodb._tcp.cluster0.nfly9dg.mongodb.net")
  .then((records) => {
    console.log("MongoDB SRV lookup succeeded!");
    console.log(records);
  })
  .catch((error) => {
    console.error("MongoDB SRV lookup failed:");
    console.error("Code:", error.code);
    console.error("Message:", error.message);
  });