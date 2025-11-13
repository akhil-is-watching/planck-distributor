# PLANCK Token Multi-Transfer Frontend

A modern, user-friendly interface for batch PLANCK token transfers on BSC Mainnet. Built with React, TypeScript, and Vite, featuring a clean black and white UI design.

## Features

- 🔗 **Wallet Integration** - Connect with MetaMask or any Web3 wallet
- 🪙 **PLANCK Token** - Dedicated interface for PLANCK token transfers
- 📤 **Bulk Transfers** - Send PLANCK tokens to multiple recipients in a single transaction
- 📁 **CSV Import** - Upload recipient lists from CSV files
- 💰 **Balance Display** - Shows your current PLANCK token balance
- ⚡ **Real-time Validation** - Instant feedback on addresses and amounts
- 📊 **Summary View** - See total amounts and recipient counts before sending
- 🎨 **Modern UI** - Clean black and white design with smooth animations
- 📱 **Responsive** - Works seamlessly on desktop and mobile devices

## Prerequisites

- [Bun](https://bun.sh/) or Node.js 18+
- MetaMask or compatible Web3 wallet
- **BSC Mainnet** network configured in your wallet
- The PLANCK token and distributor smart contract deployed on BSC Mainnet

## Installation

1. **Clone and install dependencies:**

```bash
cd frontend
bun install
```

2. **Configure environment variables:**

Create a `.env` file in the root directory:

```env
VITE_CONTRACT_ADDRESS=0x...        # Your distributor contract address
VITE_PLANCK_TOKEN_ADDRESS=0x...    # PLANCK token contract address
```

3. **Start the development server:**

```bash
bun run dev
```

The app will be available at `http://localhost:5173`

## Usage

### Connect Wallet

1. Click the "Connect Wallet" button in the header
2. Approve the connection in your Web3 wallet (e.g., MetaMask)
3. Your wallet address and current network will be displayed once connected

**Network Check:**
- The app **only works on BSC Mainnet** (Chain ID: 56)
- If you're on a different network, you'll see a warning with a button to switch
- Click "Switch to BSC Mainnet" to automatically switch networks
- The app will automatically add BSC Mainnet to your wallet if it's not already configured

### Using the App

1. After connecting your wallet, the app automatically loads your PLANCK token balance
2. The PLANCK token card displays:
   - Token name
   - Your current balance
   - Token decimals
3. Fill in recipient addresses and amounts
4. Click "+ Add Recipient" to add more recipients
5. Review the summary showing total recipients and amount
6. Click "Execute Multi-Transfer" to submit the transaction

### CSV Upload

1. Prepare a CSV file with the following format:

```csv
address,amount
0x742d35Cc6634C0532925a3b844Bc9e7595f0bEb,100.5
0x8626f6940E2eb28930eFb4CeF49B2d1F2C9C1199,250
0xdD2FD4581271e230360230F9337D5c0430Bf44C0,75.25
```

2. Click "Upload CSV File" button
3. Select your CSV file
4. Recipients will be automatically populated
5. Review and submit the transaction

**Supported CSV Formats:**
- Headers: `address`/`addr`/`to` and `amount`/`value`/`quantity`
- Columns can be in any order
- Extra columns are ignored

## Build for Production

```bash
bun run build
```

The optimized production build will be in the `dist/` directory.

## Project Structure

```
src/
├── components/
│   ├── MultiTransfer.tsx      # Main transfer component
│   └── MultiTransfer.css       # Component styles
├── lib/
│   ├── payment.ts              # Web3 integration & contract calls
│   └── ABI/
│       └── abi.json            # Smart contract ABI
├── App.tsx                     # Root component
├── main.tsx                    # Entry point
└── index.css                   # Global styles
```

## Key Functions (payment.ts)

### `connectWallet()`
Connects to the user's Web3 wallet (MetaMask, etc.)

### `multiTransfer(recipients, amounts, decimals)`
Executes a batch token transfer to multiple recipients

**Parameters:**
- `recipients`: Array of wallet addresses
- `amounts`: Array of token amounts (human-readable strings)
- `decimals`: Token decimals (default: 18)

**Returns:**
```typescript
{
  success: boolean;
  transactionHash?: string;
  error?: string;
}
```

### `rescueFunds(recipient, amount, decimals)`
Recover tokens from the contract (owner only)

### Helper Functions
- `getPlanckTokenInfo(userAddress)` - Get PLANCK token info and balance for user
- `getTokenInfo(tokenAddress)` - Get token name, symbol, and decimals
- `getMaxBatchSize()` - Get maximum allowed recipients per transaction
- `getTokenBalance(tokenAddress, accountAddress)` - Check token balance
- `parseTokenAmount(amount, decimals)` - Convert human-readable to contract units
- `formatTokenAmount(amount, decimals)` - Convert contract units to human-readable

## Smart Contract Integration

The app integrates with a token distributor smart contract that supports:

- **multiTransfer**: Batch token transfers
- **rescueFunds**: Emergency token recovery (owner only)
- **MAX_BATCH_SIZE**: Maximum recipients per transaction
- **token**: View the configured token address

## Configuration

The app is configured to work exclusively with the PLANCK token on **BSC Mainnet**. Make sure to set the following environment variables:

- `VITE_CONTRACT_ADDRESS` - The multi-transfer distributor contract address on BSC
- `VITE_PLANCK_TOKEN_ADDRESS` - The PLANCK token contract address on BSC

### Network Requirements

- **Network:** BSC Mainnet (Binance Smart Chain)
- **Chain ID:** 56
- **RPC URL:** https://bsc-dataseed.binance.org/
- **Block Explorer:** https://bscscan.com/

The app enforces BSC Mainnet usage and will prompt users to switch if they're on a different network.

## Error Handling

The app handles common errors:
- **Wrong Network** - Automatic detection and prompt to switch to BSC Mainnet
- Invalid addresses
- Insufficient balances
- Exceeded batch size
- User rejection
- Network issues

Errors are displayed with clear messages to help users resolve issues.

### Network Switching

The app includes automatic network detection:
- Detects current network on wallet connection
- Shows network status in the header
- Displays prominent warning if on wrong network
- One-click switch to BSC Mainnet
- Automatically adds BSC network if not configured
- Listens for network changes and updates UI accordingly

## Security Considerations

- All transactions require user approval in their wallet
- Address validation before submission
- Amount validation (must be positive)
- Batch size limits enforced
- No private keys are stored or transmitted

## Browser Support

- Chrome/Brave (recommended)
- Firefox
- Edge
- Safari (with limited Web3 support)

Requires MetaMask or compatible Web3 wallet extension.

## Tech Stack

- **React 19** - UI framework
- **TypeScript** - Type safety
- **Vite** - Build tool
- **ethers.js** - Ethereum library
- **CSS3** - Styling

## License

See LICENSE file for details.
