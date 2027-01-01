# How it works

Read this with the code open. The aim is that you could explain every part in an interview.

## The files

| File | Job |
| --- | --- |
| `public/subnet.js` | All the maths, the planner and the practice questions |
| `public/ai-shared.js` | What the AI is told, and the checks on its list |
| `public/app.js` | Runs the page |
| `public/scene.js` | Draws the burrow and moves the rabbit |
| `public/ascii.js` | Draws grids of characters, quickly |
| `public/art.js` | The pictures, already turned into characters |
| `public/_headers` | Security headers for the site |
| `src/worker.js` | Runs on Cloudflare and talks to the AI |
| `test/warren.test.js` | Checks that it all still works |

## The idea behind it

An IPv4 address is one number with 32 bits. The dots are only there to make it easier to read. The /24 on the end says how many bits name the network, and the rest are for machines.

To find the network, keep the network bits and turn the rest to 0. In code that's `address & mask`. For the broadcast address, turn the rest to 1.

## Questions you might get asked

**Why do you lose two addresses in each network?**
The first is the name of the network, and the last is the broadcast address, which reaches every machine. A /31 is the exception. It links two routers and uses both.

**What is VLSM?**
Variable-length subnet masking: giving each group a network that fits, instead of making them all the same size. 100 guests get a /25 and a link between two routers gets a /30.

**Why does the planner place the biggest network first?**
A network can only start at a multiple of its own size. Going from biggest to smallest means every start lines up, with no gaps in between.

**What's the quick way to do it in your head?**
Take the part of the mask that isn't 255 or 0, and subtract it from 256. For /26 that's 256 − 192 = 64, so networks start at 0, 64, 128 and 192. Find the one your address falls in.

**What does `>>> 0` do in the code?**
JavaScript treats 32-bit results as numbers that can be negative, so 192.168.0.0 would come out below zero. `>>> 0` turns it back into a positive number.

**Why not let the AI do the whole plan?**
It can read a messy description, which is hard to write code for. It's unreliable at binary, which is easy to write code for. So each does the part it's good at.

**What happens if the AI gets it wrong?**
The page shows what the AI said, and a simple backup takes each number and the words after it. I added it after the AI kept giving answers that the code couldn't read.

**What would you add next?**
IPv6, and exporting a plan as router commands.
