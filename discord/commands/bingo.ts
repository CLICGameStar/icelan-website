import { ApplicationCommandOptionType, MessageFlags, PermissionFlagsBits } from "discord.js";
import { DiscordCommand } from "../discord";
import { addBingoEntryToDB, BingoEntry, createParticipantsBingos, getBingoEntry, validateParticipantBingoEntry } from "@/database/bingo";
import { throwError } from "../error";
import { openDatabase } from "@/database/main";
import { getParticipantFromDiscordId } from "@/database/participants";

/**
 * Bingo JSON:
 * [
 *      {
 *          name: <name>,
 *          index: <index>,
 *          mapping: <mapping>,
 *          points: <points> 
 *      },
 *      ...
 * ]
 */
const ADD_BINGO_ENTRIES: DiscordCommand = {
    name: "add_bingo_entries",
    description: "Create the bingo table in NICeLAN.",
    defaultMemberPermissions: PermissionFlagsBits.Administrator,
    options: [
        {
            name: "entries",
            description: "JSON describing every bingo entry.",
            type: ApplicationCommandOptionType.String,
            required: true
        }
    ],
    async handler(interaction) {
        await interaction.deferReply({flags: MessageFlags.Ephemeral});

        const entries: BingoEntry[] = JSON.parse(interaction.options.getString("entries") ?? "");        
        entries.forEach(e => {
            if (e.index > 24 || e.index < 0) throwError({
                type: "invalid_data",
                source: "user",
                message: `index out of bound (${e.index} for entry ${e.name})`
            });
            if (e.mapping > 24 || e.mapping < 0) throwError({
                type: "invalid_data",
                source: "user",
                message: `mapping out of bound (${e.mapping}) for entry ${e.name}`
            });

            addBingoEntryToDB(e)            
        });

        await createParticipantsBingos();

        await interaction.editReply({content: "Entries successfully added to the database"});
    }    
}

const SET_BINGO_LINE_POINTS: DiscordCommand = {
    name: "set_bingo_line_points",
    description: "Set the points awarded for completing a row or column",
    defaultMemberPermissions: PermissionFlagsBits.Administrator,
    options: [
        {
            name: "points",
            description: "points",
            type: ApplicationCommandOptionType.Integer,
            required: true
        }
    ],
    async handler(interaction) {
        await interaction.deferReply({flags: MessageFlags.Ephemeral});
        (await openDatabase()).prepare(
            `INSERT OR REPLACE INTO bingo_line_points(points) VALUES (?)`
        ).run(interaction.options.getInteger("points") ?? 0);
        await interaction.editReply({content: "Successfully set number of points for bingo lines"});
    }
};

const VALIDATE_BINGO_CASE: DiscordCommand = {
    name: "validate_bingo_case",
    description: "Validate a case of a participant's bingo",
    defaultMemberPermissions: PermissionFlagsBits.Administrator,
    options: [
        {
            name: "index",
            description: "index of the bingo case to validate",
            type: ApplicationCommandOptionType.Integer,
            required: true,
        },
        {
            name: "discord_user",
            description: "Discord user who validated a bingo case",
            type: ApplicationCommandOptionType.User,
            required: true,
        }
    ],
    async handler(interaction) {
        await interaction.deferReply({flags: MessageFlags.Ephemeral});

        const p = await getParticipantFromDiscordId(interaction.options.getUser("discord_user")?.id ?? "");

        const entry = await getBingoEntry(interaction.options.getInteger("index")!);

        await validateParticipantBingoEntry(p.id, entry.mapping);

        await interaction.editReply({content: "Successfully validated bingo case"});
    }
}

export const BINGO_COMMANDS = [
    ADD_BINGO_ENTRIES,
    SET_BINGO_LINE_POINTS,
    VALIDATE_BINGO_CASE
];